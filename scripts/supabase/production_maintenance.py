#!/usr/bin/env python3
"""Operator jobs for the self-hosted Soullink database (Linux, Python 3.11+)."""

import argparse
from datetime import datetime, timedelta, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import sys
import tarfile
from uuid import uuid4


BACKUP_AGE = timedelta(days=14)
UPLOAD_AGE = timedelta(hours=24)
WARN_AGE = timedelta(hours=23)
# The hourly job leaves one hour of headroom before the seven-day limit.
LOG_AGE = timedelta(days=7, hours=-1)
NAME = re.compile(
    r"(?P<stamp>[0-9]{8}T[0-9]{6}Z)-[0-9a-f]{32}-(?P<digest>[0-9a-f]{64})"
    r"\.tar\.age(?P<marker>\.complete)?"
)
STAGED = ("database.dump", "roles.sql", "manifest.json", "backup.tar.age")


def require(condition, message):
    if not condition:
        raise ValueError(message)


def run(*command, **kwargs):
    return subprocess.run(command, check=True, **kwargs)


def fingerprint(stream):
    with stream:
        digest = hashlib.sha256()
        size = 0
        while chunk := stream.read(1024 * 1024):
            digest.update(chunk)
            size += len(chunk)
        return digest.hexdigest(), size


class Maintenance:
    def __init__(self, config, now):
        self.config = config
        self.now = now
        self.environment = config["environment"]
        self.system_id = config["system_id"]
        require(self.environment in ("production", "staging"), "Invalid environment")
        require(re.fullmatch(r"[0-9]{1,20}", self.system_id), "Invalid system identifier")
        compose_dir = Path(config["compose_dir"])
        require(compose_dir.is_absolute() and compose_dir.is_dir(), "Invalid Compose directory")
        self.compose_dir = compose_dir.resolve()
        require(self.compose_dir == compose_dir, "Use a canonical Compose directory")
        require(re.fullmatch(r"[a-zA-Z0-9_-]+", config["remote"]), "Invalid rclone remote name")
        self.remote = f'{config["remote"]}:{self.environment}-{self.system_id}'
        self.rclone = ("rclone", "--config", config["rclone_config"])
        self.work = Path(config["staging_dir"])

    def limit(self, name):
        value = self.config[name]
        require(type(value) is int and value > 0, f"Invalid limit: {name}")
        return value

    def compose(self, *command, **kwargs):
        # Compose resolves relative COMPOSE_FILE entries from the working directory.
        return run("docker", "compose", *command, cwd=self.compose_dir, **kwargs)

    def database(self, *command, **kwargs):
        return self.compose("exec", "-T", "db", *command, **kwargs)

    def sql(self, query, database="postgres"):
        return self.database(
            "psql", "-XqAt", "-v", "ON_ERROR_STOP=1", "-U", "supabase_admin", "-d", database,
            input=query, stdout=subprocess.PIPE, text=True,
        ).stdout.strip()

    def check_database(self):
        result = self.sql("""
            SELECT current_database(), current_setting('app.environment', true),
                   system_identifier FROM pg_control_system();
        """)
        require(result == f"postgres|{self.environment}|{self.system_id}",
                "Unexpected Supabase database identity")

    def clear_staging(self):
        for name in STAGED:
            path = self.work / name
            if path.exists() or path.is_symlink():
                require(path.is_file() and not path.is_symlink(), "Unexpected staging entry")
                path.unlink()

    def upload(self, path, stamp):
        digest, size = fingerprint(path.open("rb"))
        name = f"{stamp.strftime('%Y%m%dT%H%M%SZ')}-{uuid4().hex}-{digest}.tar.age"
        destination = f"{self.remote}/{name}"
        run(*self.rclone, "copyto", "--inplace", str(path), destination)
        with subprocess.Popen((*self.rclone, "cat", destination), stdout=subprocess.PIPE) as reader:
            actual = fingerprint(reader.stdout)
            require(reader.wait() == 0 and actual == (digest, size), "Offsite upload verification failed")
        run(*self.rclone, "touch", f"{destination}.complete")
        items = self.list_backups()
        require(name in items and items[name][1:] == (size, False),
                "Offsite publication verification failed")
        print(f"Verified backup published, {size} bytes")

    def capture_database(self, stamp):
        self.check_database()
        metadata = self.sql("""
            SELECT json_build_object(
                'postgres_version', current_setting('server_version'),
                'migrations', (SELECT coalesce(json_agg(version ORDER BY version), '[]'::json)
                               FROM supabase_migrations.schema_migrations),
                'extensions', (SELECT json_object_agg(extname, extversion) FROM pg_extension)
            ) WHERE NOT EXISTS (SELECT FROM storage.buckets)
                AND NOT EXISTS (SELECT FROM storage.objects);
        """)
        require(metadata, "Storage data needs a coordinated object backup")
        manifest = json.loads(metadata)
        dump = self.work / "database.dump"
        with dump.open("xb") as output:
            self.database(
                "pg_dump", "-U", "supabase_admin", "-d", "postgres",
                "--format=custom", "--lock-wait-timeout=10000",
                "--exclude-table-data-and-children=auth.audit_log_entries",
                "--exclude-table-data-and-children=_analytics.*",
                stdout=output,
            )
        with dump.open("rb") as source:
            self.database("pg_restore", "--file=/dev/null", stdin=source)
        with (self.work / "roles.sql").open("xb") as output:
            self.database("pg_dumpall", "-U", "supabase_admin", "--roles-only",
                          "--no-role-passwords", stdout=output)
        self.check_database()
        require(self.sql("SELECT NOT EXISTS (SELECT FROM storage.buckets) "
                         "AND NOT EXISTS (SELECT FROM storage.objects);") == "t",
                "Storage data appeared during capture")
        migrations = self.sql("""
            SELECT coalesce(json_agg(version ORDER BY version), '[]'::json)
            FROM supabase_migrations.schema_migrations;
        """)
        require(json.loads(migrations) == manifest["migrations"], "Migration history changed during capture")
        manifest.update(
            format=1,
            captured_at=stamp.isoformat(),
            environment=self.environment,
            system_id=self.system_id,
            compose_images=self.compose("config", "--images", text=True,
                                        stdout=subprocess.PIPE).stdout.splitlines(),
            excluded=["auth.audit_log_entries rows", "_analytics rows", "other databases",
                      "Storage bytes", "role passwords", "host configuration and logs"],
        )
        (self.work / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")

    def capture(self):
        self.clear_staging()
        try:
            stamp = datetime.now(timezone.utc)
            self.capture_database(stamp)
            encrypted = self.work / "backup.tar.age"
            with subprocess.Popen(
                ["age", "--encrypt", "--recipients-file", self.config["age_recipients"],
                 "--output", str(encrypted)], stdin=subprocess.PIPE,
            ) as encryption:
                with encryption.stdin, tarfile.open(fileobj=encryption.stdin, mode="w|") as archive:
                    for name in STAGED[:-1]:
                        archive.add(self.work / name, arcname=name)
                require(encryption.wait() == 0, "Backup encryption failed")
            self.upload(encrypted, stamp)
        finally:
            self.clear_staging()

    def list_backups(self):
        listing = run(*self.rclone, "lsjson", "--no-modtime", "--no-mimetype", self.remote,
                      stdout=subprocess.PIPE, text=True)
        items = {}
        for entry in json.loads(listing.stdout):
            name, size = entry["Path"], entry["Size"]
            match = NAME.fullmatch(name)
            require(match and not entry["IsDir"] and name not in items and size >= 0
                    and (not match["marker"] or size == 0), "Unexpected entry in backup directory")
            stamp = datetime.strptime(match["stamp"], "%Y%m%dT%H%M%SZ").replace(tzinfo=timezone.utc)
            # A capture can start after this invocation's initial clock reading.
            require(stamp <= datetime.now(timezone.utc), "Future-dated backup entry")
            items[name] = (stamp, size)
        return {
            name: (stamp, size, not (
                items.get(name.removesuffix(".complete"), (None, 0))[1] > 0
                and f'{name.removesuffix(".complete")}.complete' in items
            ))
            for name, (stamp, size) in items.items()
        }

    def expire(self, apply):
        items = self.list_backups()
        candidates = {
            name: info for name, info in items.items()
            if info[0] <= self.now - (UPLOAD_AGE if info[2] else BACKUP_AGE)
        }
        total = sum(size for _, size, _ in candidates.values())
        oldest = min((stamp for stamp, _, _ in candidates.values()), default=None)
        print(f"Expiry at {self.now.isoformat()}: {len(candidates)} objects, {total} bytes, "
              f"oldest {oldest}, {sum(item[2] for item in candidates.values())} incomplete")
        require(len(candidates) <= self.limit("max_expire_objects")
                and total <= self.limit("max_expire_bytes"), "Offsite expiry exceeds configured limits")
        if apply and candidates:
            require(self.list_backups() == items, "Backup directory changed during expiry")
            # Withdraw the completion marker before removing its payload.
            for name in sorted(candidates, key=lambda name: not name.endswith(".complete")):
                run(*self.rclone, "deletefile", f"{self.remote}/{name}")
            require(candidates.keys().isdisjoint(self.list_backups()), "Offsite expiry verification failed")

    def status(self):
        items = self.list_backups().values()
        latest = max((stamp for stamp, size, pending in items if size and not pending), default=None)
        total = sum(size for _, size, _ in items)
        print(f"Latest verified recovery point: {latest}. Offsite usage: {total} bytes")
        warnings = []
        if latest is None or latest <= self.now - WARN_AGE:
            warnings.append("Recovery point is missing or approaching 24 hours")
        if any(pending for _, _, pending in items):
            warnings.append("Incomplete offsite upload")
        if any(stamp <= self.now - BACKUP_AGE for stamp, _, _ in items):
            warnings.append("Overdue backup expiry")
        if total >= self.limit("warn_remote_bytes"):
            warnings.append("Offsite usage exceeds its warning limit")
        require(not warnings, ". ".join(warnings))

    def expire_logs(self, apply, cutoff):
        self.check_database()
        tables = self.config.get("logflare_tables", [])
        require(isinstance(tables, list) and len(set(tables)) == len(tables)
                and all(re.fullmatch(r"_analytics\.[a-zA-Z0-9_-]{1,63}", table) for table in tables),
                "Invalid Logflare table allowlist")
        row_limit = self.limit("max_log_rows")
        byte_limit = self.limit("max_log_bytes")
        cutoff = cutoff.astimezone(timezone.utc)
        audit = ("auth.audit_log_entries", "created_at", "timestamptz",
                 f"'{cutoff.isoformat()}'::timestamptz", "created_at")
        targets = [("postgres", [audit])]
        if tables:
            database = self.config["logflare_database"]
            require(database in ("postgres", "_supabase"), "Unexpected Logflare database")
            logs = self.logflare_targets(database, tables, cutoff)
            if database == "postgres":
                targets[0][1].extend(logs)
            else:
                targets.append((database, logs))
        for database, logs in targets:
            self.expire_log_database(database, logs, row_limit, byte_limit, apply)

    def logflare_targets(self, database, tables, cutoff):
        relations = [f'_analytics."{table.split(".")[1]}"' for table in tables]
        names = ", ".join(f"'{relation}'" for relation in relations)
        column_types = json.loads(self.sql(f"""
            SELECT json_object_agg(target.name, format_type(column_type.atttypid, NULL))
            FROM unnest(ARRAY[{names}]) AS target(name)
            LEFT JOIN pg_attribute column_type
              ON column_type.attrelid = to_regclass(target.name)
             AND column_type.attname = 'timestamp' AND NOT column_type.attisdropped;
        """, database))
        # Logflare 1.56 stores UTC wall-clock time after converting Unix microseconds.
        micros = (cutoff - datetime(1970, 1, 1, tzinfo=timezone.utc)) // timedelta(microseconds=1)
        formats = {
            "bigint": (f"{micros}::bigint", 'to_timestamp("timestamp" / 1000000.0)'),
            "timestamp without time zone": (
                f"'{cutoff.replace(tzinfo=None).isoformat()}'::timestamp",
                '"timestamp" AT TIME ZONE \'UTC\'',
            ),
        }
        targets = []
        for relation in relations:
            column_type = column_types[relation]
            require(column_type in formats, f"Missing or unsupported Logflare timestamp: {relation}")
            literal, oldest = formats[column_type]
            targets.append((relation, "timestamp", column_type, literal, oldest))
        return targets

    def expire_log_database(self, database, logs, row_limit, byte_limit, apply):
        # A reviewed table allowlist and fixed cutoff are used in both preview and execution.
        commands = ["BEGIN;", "SET LOCAL lock_timeout = '3s';", "SET LOCAL statement_timeout = '90s';"]
        environment_check = (
            f"OR current_setting('app.environment', true) IS DISTINCT FROM '{self.environment}'"
            if database == "postgres" else ""
        )
        commands.append(f"""
            DO $$ BEGIN
                IF current_database() <> '{database}' {environment_check}
                    OR (SELECT system_identifier::text FROM pg_control_system()) <> '{self.system_id}'
                THEN RAISE EXCEPTION 'Unexpected database identity'; END IF;
            END $$;
        """)
        commands.append("""
            CREATE TEMP TABLE expiry_counts (
                sink text, rows bigint, bytes bigint, oldest timestamptz
            ) ON COMMIT DROP;
        """)
        for table, timestamp, column_type, literal, oldest in logs:
            event_column = (
                f"""OR NOT EXISTS (SELECT FROM pg_attribute WHERE attrelid = '{table}'::regclass
                                   AND attname = 'event_message' AND NOT attisdropped)"""
                if table.startswith("_analytics.") else ""
            )
            if apply:
                commands.append(f"LOCK TABLE {table} IN SHARE ROW EXCLUSIVE MODE;")
            commands.append(f"""
                DO $$ BEGIN
                    IF NOT EXISTS (SELECT FROM pg_class WHERE oid = '{table}'::regclass
                                   AND relkind IN ('r', 'p') AND NOT relispartition)
                       OR NOT EXISTS (SELECT FROM pg_attribute WHERE attrelid = '{table}'::regclass
                                      AND attname = '{timestamp}' AND NOT attisdropped
                                      AND atttypid = '{column_type}'::regtype)
                       {event_column}
                       OR EXISTS (SELECT FROM {table} WHERE "{timestamp}" IS NULL)
                    THEN RAISE EXCEPTION 'Unexpected log relation or missing event time: {table}'; END IF;
                END $$;
                INSERT INTO expiry_counts
                SELECT '{table}', count(*), coalesce(sum(pg_column_size(t)), 0), min({oldest})
                FROM {table} t WHERE "{timestamp}" < {literal};
            """)
        commands.append(f"""
            SELECT sink, rows, bytes, oldest AT TIME ZONE 'UTC' FROM expiry_counts ORDER BY sink;
            DO $$ BEGIN
                IF (SELECT sum(rows) > {row_limit} OR sum(bytes) > {byte_limit} FROM expiry_counts)
                THEN RAISE EXCEPTION 'Log expiry exceeds configured limits'; END IF;
            END $$;
        """)
        if apply:
            for table, timestamp, _, literal, _ in logs:
                condition = f'"{timestamp}" < {literal}'
                commands.append(f"""
                    DO $$ DECLARE deleted bigint; BEGIN
                        DELETE FROM {table} WHERE {condition};
                        GET DIAGNOSTICS deleted = ROW_COUNT;
                        IF deleted <> (SELECT rows FROM expiry_counts WHERE sink = '{table}')
                           OR EXISTS (SELECT FROM {table} WHERE {condition})
                        THEN RAISE EXCEPTION 'Log expiry verification failed'; END IF;
                    END $$;
                """)
        commands.append("COMMIT;")
        try:
            print(self.sql("\n".join(commands), database))
        except subprocess.CalledProcessError as error:
            if error.stdout:
                # This query emits only the aggregate preview before a rollback.
                print(error.stdout.strip())
            raise


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--config", required=True, type=Path)
    parser.add_argument("job", choices=("capture", "expire", "status", "logs"))
    parser.add_argument("--apply", action="store_true", help="Enable deletion for expire and logs")
    parser.add_argument("--at", type=datetime.fromisoformat, help="Fixed UTC reference time for dry-run")
    args = parser.parse_args()
    now = datetime.now(timezone.utc)
    if args.at and (args.apply or args.job not in ("expire", "logs")
                    or args.at.utcoffset() != timedelta(0) or args.at > now):
        parser.error("--at requires a past UTC timestamp and an expiry dry-run")

    import fcntl

    os.umask(0o077)
    try:
        config = json.loads(args.config.read_text(encoding="utf-8"))
        job = Maintenance(config, args.at or now)
        require(job.work.is_absolute() and job.work.resolve() == job.work, "Invalid staging directory")
        job.work.mkdir(mode=0o700, exist_ok=True)
        info = job.work.stat()
        require(stat.S_IMODE(info.st_mode) == 0o700 and info.st_uid == os.geteuid(),
                "Staging directory must be mode 0700 and owned by the operator")
        with os.fdopen(os.open(job.work / ".lock", os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600),
                       "w") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            if args.job == "capture":
                job.capture()
            elif args.job == "expire":
                if args.apply:
                    job.clear_staging()
                job.expire(args.apply)
            elif args.job == "status":
                job.status()
            else:
                cutoff = job.now.replace(microsecond=0) - LOG_AGE
                print(f"Log expiry cutoff UTC: {cutoff.isoformat()}")
                job.expire_logs(args.apply, cutoff)
    except subprocess.CalledProcessError as error:
        sys.exit(f"Maintenance failed: {error.cmd[0]} exited with status {error.returncode}")
    except (OSError, ValueError, TypeError, KeyError) as error:
        sys.exit(f"Maintenance failed: {error}")


if __name__ == "__main__":
    main()
