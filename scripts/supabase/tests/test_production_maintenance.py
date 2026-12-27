from datetime import datetime, timedelta, timezone
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
from uuid import uuid4

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import production_maintenance as maintenance


NOW = datetime(2026, 12, 27, tzinfo=timezone.utc)


def config(directory, system_id="123"):
    return {
        "environment": "staging", "system_id": system_id, "compose_dir": str(directory),
        "staging_dir": str(directory), "remote": "test", "rclone_config": "fixture",
        "max_expire_objects": 8, "max_expire_bytes": 1000, "max_log_rows": 20,
        "max_log_bytes": 100000, "warn_remote_bytes": 1000,
    }


def entry(age, suffix="", size=10):
    stamp = (NOW - age).strftime("%Y%m%dT%H%M%SZ")
    return {"Path": f"{stamp}-{'a' * 32}-{'b' * 64}.tar.age{suffix}", "IsDir": False, "Size": size}


def marker(payload):
    return {**payload, "Path": payload["Path"] + ".complete", "Size": 0}


class OffsiteTests(unittest.TestCase):
    def setUp(self):
        self.job = maintenance.Maintenance(config(Path.cwd().resolve()), NOW)
        self.expired = entry(timedelta(days=14))
        self.recent = entry(timedelta(days=14, seconds=-1))
        self.stale = entry(timedelta(hours=24), size=0)
        self.uploading = entry(timedelta(hours=23))
        self.kept = [self.recent, marker(self.recent), self.uploading]
        self.entries = [self.expired, marker(self.expired), self.stale, *self.kept]

    def remote(self, *args, **kwargs):
        if "lsjson" in args:
            return subprocess.CompletedProcess(args, 0, json.dumps(self.entries))
        if "deletefile" in args:
            self.deleted.append(args[-1])
            name = args[-1].split("/")[-1]
            self.entries = [item for item in self.entries if item["Path"] != name]
            return subprocess.CompletedProcess(args, 0)
        self.fail(f"Unexpected remote operation {args}")

    def test_expiry_dry_run_and_apply_keep_recent_and_active_uploads(self):
        self.deleted = []
        with patch.object(maintenance, "run", side_effect=self.remote):
            self.job.expire(False)
            self.assertEqual(self.deleted, [])
            self.job.expire(True)
        self.assertEqual(self.entries, self.kept)
        self.assertTrue(self.deleted[0].endswith(".complete"))

    def test_expiry_aborts_on_unexpected_target_or_excessive_scope(self):
        self.deleted = []
        with patch.object(maintenance, "run", side_effect=self.remote):
            self.entries.append({"Path": "../unexpected", "IsDir": False, "Size": 1})
            with self.assertRaisesRegex(ValueError, "Unexpected entry"):
                self.job.expire(True)
            self.entries.pop()
            self.job.config["max_expire_bytes"] = 1
            with self.assertRaisesRegex(ValueError, "exceeds configured limits"):
                self.job.expire(True)
        self.assertEqual(self.deleted, [])

    def test_interrupted_deletion_leaves_payload_eligible_as_incomplete(self):
        self.entries.remove(marker(self.expired))
        self.deleted = []
        with patch.object(maintenance, "run", side_effect=self.remote):
            self.job.expire(True)
        self.assertEqual(self.entries, self.kept)

    def test_corrupt_upload_never_gets_a_completion_marker(self):
        with tempfile.TemporaryDirectory() as directory:
            encrypted = Path(directory) / "backup.tar.age"
            encrypted.write_bytes(b"test ciphertext")
            with patch.object(maintenance, "run") as remote, patch.object(
                maintenance.subprocess, "Popen"
            ) as popen:
                reader = popen.return_value.__enter__.return_value
                reader.stdout = io.BytesIO(b"bad ciphertext!")
                reader.wait.return_value = 0
                with self.assertRaisesRegex(ValueError, "upload verification failed"):
                    self.job.upload(encrypted, NOW)
                self.assertEqual(remote.call_count, 1)
                self.assertIn("copyto", remote.call_args.args)


@unittest.skipUnless(os.environ.get("SOULLINK_TEST_POSTGRES") == "1", "requires disposable Docker")
class PostgresTests(unittest.TestCase):
    def test_capture_restore_and_bounded_log_expiry(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory).resolve()
            (root / ".env").write_text(
                "COMPOSE_PATH_SEPARATOR=|\nCOMPOSE_FILE=compose.yaml|docker-compose.logs.yml\n",
                encoding="utf-8",
            )
            (root / "docker-compose.logs.yml").write_text(
                json.dumps({"services": {"db": {"image": "postgres:17"}}}), encoding="utf-8",
            )
            (root / "compose.yaml").write_text(json.dumps({
                "name": f"soullink-retention-test-{uuid4().hex[:8]}",
                "services": {"db": {
                    "environment": {"POSTGRES_USER": "supabase_admin",
                                    "POSTGRES_HOST_AUTH_METHOD": "trust",
                                    "POSTGRES_DB": "postgres"},
                    "healthcheck": {"test": ["CMD", "pg_isready", "-h", "127.0.0.1",
                                             "-U", "supabase_admin", "-d", "postgres"],
                                    "interval": "1s", "timeout": "2s", "retries": 30},
                }},
            }), encoding="utf-8")
            job = maintenance.Maintenance(config(root), NOW)
            try:
                job.compose("up", "-d", "--wait")
                job.system_id = job.sql("SELECT system_identifier FROM pg_control_system();")
                job.sql("""
                    ALTER DATABASE postgres SET app.environment = 'staging';
                    ALTER DATABASE postgres SET timezone = 'America/New_York';
                    CREATE SCHEMA auth;
                    CREATE TABLE auth.audit_log_entries(id int, created_at timestamptz);
                    CREATE TABLE auth.users(id int PRIMARY KEY);
                    INSERT INTO auth.users VALUES (9);
                    CREATE TABLE public.trackers(id int PRIMARY KEY, owner int REFERENCES auth.users);
                    INSERT INTO public.trackers VALUES (1, 9);
                    CREATE SCHEMA storage;
                    CREATE TABLE storage.buckets(id int);
                    CREATE TABLE storage.objects(id int);
                    CREATE SCHEMA supabase_migrations;
                    CREATE TABLE supabase_migrations.schema_migrations(version text);
                    INSERT INTO supabase_migrations.schema_migrations VALUES ('20261227000000');
                    INSERT INTO auth.audit_log_entries VALUES
                        (1, '2026-12-19T00:00:00Z'), (2, '2026-12-20T01:00:00Z'),
                        (3, '2026-12-27T00:00:00Z');
                    CREATE SCHEMA _analytics;
                    CREATE TABLE _analytics.events(id int, event_message text, "timestamp" bigint);
                    INSERT INTO _analytics.events VALUES
                        (1, 'expired', extract(epoch FROM '2026-12-19T00:00:00Z'::timestamptz) * 1000000),
                        (2, 'at cutoff', extract(epoch FROM '2026-12-20T01:00:00Z'::timestamptz) * 1000000);
                """)
                job.sql("CREATE DATABASE _supabase;")
                job.sql("""
                    CREATE SCHEMA _analytics;
                    CREATE TABLE _analytics.log_events_example(
                        id int, event_message text, "timestamp" timestamp without time zone
                    );
                    INSERT INTO _analytics.log_events_example VALUES
                        (1, 'expired', '2026-12-20T00:59:59.999999'),
                        (2, 'at cutoff', '2026-12-20T01:00:00'),
                        (3, 'recent', '2026-12-20T01:00:00.000001');
                    CREATE TABLE _analytics.saved_search_counters("timestamp" timestamp without time zone);
                    INSERT INTO _analytics.saved_search_counters VALUES ('2026-12-19T00:00:00');
                    ALTER DATABASE _supabase SET timezone = 'America/New_York';
                """, "_supabase")
                job.capture_database(NOW)
                manifest = json.loads((root / "manifest.json").read_text(encoding="utf-8"))
                self.assertEqual(manifest["migrations"], ["20261227000000"])
                job.sql("CREATE DATABASE restore_fixture TEMPLATE template0;")
                with (root / "database.dump").open("rb") as source:
                    job.database(
                        "pg_restore", "-U", "supabase_admin", "--exit-on-error", "--single-transaction",
                        "--dbname=restore_fixture",
                        stdin=source,
                    )
                self.assertEqual(job.sql("""
                    SELECT trackers.id, users.id FROM trackers JOIN auth.users ON users.id = trackers.owner;
                """, "restore_fixture"), "1|9")
                self.assertEqual(job.sql("SELECT count(*) FROM auth.audit_log_entries;",
                                         "restore_fixture"), "0")
                self.assertEqual(job.sql("SELECT count(*) FROM _analytics.events;",
                                         "restore_fixture"), "0")
                job.sql("INSERT INTO storage.objects VALUES (1);")
                with self.assertRaisesRegex(ValueError, "coordinated object backup"):
                    job.capture_database(NOW)
                job.config.update(logflare_database="postgres", logflare_tables=["_analytics.events"])
                cutoff = NOW - maintenance.LOG_AGE
                job.expire_logs(False, cutoff)
                self.assertEqual(job.sql("SELECT count(*) FROM auth.audit_log_entries;"), "3")
                job.config["max_log_rows"] = 1
                with self.assertRaises(subprocess.CalledProcessError):
                    job.expire_logs(True, cutoff)
                self.assertEqual(job.sql("SELECT count(*) FROM auth.audit_log_entries;"), "3")
                job.config["max_log_rows"] = 2
                job.expire_logs(True, cutoff)
                self.assertEqual(job.sql("SELECT array_agg(id ORDER BY id) FROM auth.audit_log_entries;"),
                                 "{2,3}")
                self.assertEqual(job.sql("SELECT array_agg(id ORDER BY id) FROM _analytics.events;"), "{2}")
                job.config.update(
                    logflare_database="_supabase",
                    logflare_tables=["_analytics.log_events_example", "_analytics.saved_search_counters"],
                )
                with self.assertRaises(subprocess.CalledProcessError):
                    job.expire_logs(True, cutoff)
                self.assertEqual(job.sql("SELECT count(*) FROM _analytics.log_events_example;", "_supabase"), "3")
                job.config["logflare_tables"].remove("_analytics.saved_search_counters")
                job.expire_logs(False, cutoff)
                self.assertEqual(job.sql("SELECT count(*) FROM _analytics.log_events_example;", "_supabase"), "3")
                job.expire_logs(True, cutoff)
                self.assertEqual(job.sql(
                    "SELECT array_agg(id ORDER BY id) FROM _analytics.log_events_example;", "_supabase"
                ), "{2,3}")
                self.assertEqual(job.sql("SELECT count(*) FROM _analytics.saved_search_counters;", "_supabase"),
                                 "1")
            finally:
                job.compose("down", "-v")


if __name__ == "__main__":
    unittest.main()
