#!/usr/bin/env bash
# Shared implementation for the offline, same-version PostgreSQL transfer.
set -euo pipefail
umask 077

copy_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
tables=(auth.users auth.identities public.profiles public.trackers public.tracker_members public.tracker_states public.rulesets)
die() { printf '%s\n' "$*" >&2; exit 1; }
hash_file() { sha256sum -- "$1" | cut -d ' ' -f 1; }

initialize() {
  compose_dir=$(cd -- "$1" && pwd)
  environment=$2
  system_id=$3
  [[ $environment == production || $environment == staging ]] || die 'Expected production or staging environment.'
  [[ $system_id =~ ^[0-9]{1,20}$ ]] || die 'Expected the PostgreSQL system identifier.'
  for command in docker sha256sum tar; do
    command -v "$command" >/dev/null || die "Missing command: $command"
  done
  work=$(mktemp -d)
  trap 'rm -rf -- "$work"' EXIT
}

compose() { (cd -- "$compose_dir" && docker compose "$@"); }
db() { compose exec -T db "$@"; }
sql() { db psql -X -U supabase_admin -d postgres -v ON_ERROR_STOP=1 "$@"; }
query() { sql -At -c "$1"; }
dump() { db pg_dump -U supabase_admin -d postgres "$@"; }

identity() {
  query "select current_database() || '|' || coalesce(current_setting('app.environment', true), '') || '|' || system_identifier from pg_control_system()"
}

check_identity() {
  [[ $(identity) == "postgres|$environment|$system_id" ]] || die 'Unexpected database identity or environment.'
}

identity_assertion() {
  cat <<SQL
DO \$\$ BEGIN
  IF current_database() <> 'postgres' OR current_setting('app.environment', true) IS DISTINCT FROM '$environment'
     OR (SELECT system_identifier::text FROM pg_control_system()) <> '$system_id' THEN
    RAISE EXCEPTION 'Unexpected database identity or environment';
  END IF;
END \$\$;
SQL
}

check_migrations() {
  local file
  for file in "$copy_dir"/../../supabase/migrations/*.sql; do
    basename "$file" | cut -d _ -f 1
  done | LC_ALL=C sort > "$work/repository-migrations"
  query 'select version from supabase_migrations.schema_migrations order by version' > "$work/current-migrations"
  cmp -s "$work/repository-migrations" "$work/current-migrations" || die 'Database migration ledger differs from this repository revision.'
}

compatibility_manifest() {
  local auth_container auth_image schema_hash
  auth_container=$(compose ps -aq auth)
  [[ -n $auth_container && $auth_container != *$'\n'* ]] || die 'Expected exactly one Auth container.'
  auth_image=$(docker inspect --format '{{.Image}}' "$auth_container")
  # pg_dump versions with randomized psql restriction keys differ on every run.
  # Retain owners, ACLs, RLS, triggers, and all other schema definitions.
  schema_hash=$(dump --schema-only | sed '/^\\restrict /d; /^\\unrestrict /d' | sha256sum | cut -d ' ' -f 1)
  printf 'format|1\nauth-image|%s\nschema|%s\n' "$auth_image" "$schema_hash"
  sql -qAt <<'SQL'
SELECT 'postgres|' || current_setting('server_version') || '|' || pg_encoding_to_char(encoding)
  || '|' || datcollate || '|' || datctype
  || '|' || coalesce(to_jsonb(d)->>'datlocale', to_jsonb(d)->>'daticulocale', '')
  || '|' || coalesce(datcollversion, '') || '|' || coalesce(pg_database_collation_actual_version(oid), '')
FROM pg_database d WHERE datname = current_database();
SELECT 'extension|' || extname || '|' || extversion FROM pg_extension ORDER BY extname COLLATE "C";
SELECT 'role|' || (to_jsonb(r) - 'oid' - 'rolpassword')::text FROM pg_roles r ORDER BY rolname COLLATE "C";
SELECT 'membership|' || jsonb_build_array(
  pg_get_userbyid(roleid), pg_get_userbyid(member), pg_get_userbyid(grantor),
  to_jsonb(m) - 'oid' - 'roleid' - 'member' - 'grantor'
)::text FROM pg_auth_members m ORDER BY 1;
SELECT 'publication|' || pubname || '|' || schemaname || '|' || tablename FROM pg_publication_tables ORDER BY 1;
SELECT 'replica-identity|' || n.nspname || '.' || c.relname || '|' || c.relreplident::text
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname IN ('public', 'private', 'auth', 'storage') AND c.relkind IN ('r', 'p') ORDER BY 1;
SELECT 'auth-migration|' || version FROM auth.schema_migrations ORDER BY version;
SELECT 'storage-migration|' || jsonb_build_array(id, to_jsonb(m)->>'name', to_jsonb(m)->>'hash')::text
FROM storage.migrations m ORDER BY id;
SQL
  sed 's/^/migration|/' "$work/current-migrations"
}

scope_assertions() {
  local mode=$1
  # Fail closed for additional persisted application/Auth/Storage data.
  # Session-related Auth rows may exist on the frozen source only.
  sed "s/__MODE__/$mode/g" "$copy_dir/production-copy-scope.sql"
}

data_manifest_sql() {
  local table
  for table in "${tables[@]}"; do
    printf "SELECT '%s', count(*), encode(sha256(convert_to(coalesce(string_agg(to_jsonb(t)::text, E'\\\\n' ORDER BY to_jsonb(t)::text COLLATE \"C\"), ''), 'UTF8')), 'hex') FROM %s t;\n" "$table" "$table"
  done
}

data_manifest() {
  { printf 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;\nSET TIME ZONE \x27UTC\x27;\nSET DateStyle TO ISO, YMD;\n'; data_manifest_sql; printf 'COMMIT;\n'; } | sql -qAt -F '|'
}

validate_manifest() {
  local table count digest extra index=0
  while IFS='|' read -r table count digest extra; do
    [[ $index -lt ${#tables[@]} && $table == "${tables[index]}" && $count =~ ^[0-9]+$ && $digest =~ ^[0-9a-f]{64}$ && -z $extra ]] || die 'Invalid data manifest.'
    index=$((index + 1))
  done < "$work/data-manifest"
  [[ $index -eq ${#tables[@]} ]] || die 'Incomplete data manifest.'
}

manifest_assertions() {
  local table count digest
  printf "SET TIME ZONE 'UTC';\nSET DateStyle TO ISO, YMD;\nDO \$\$ BEGIN\n"
  while IFS='|' read -r table count digest; do
    cat <<SQL
  IF (SELECT count(*) FROM $table) <> $count OR
     (SELECT encode(sha256(convert_to(coalesce(string_agg(to_jsonb(t)::text, E'\n' ORDER BY to_jsonb(t)::text COLLATE "C"), ''), 'UTF8')), 'hex') FROM $table t) <> '$digest' THEN
    RAISE EXCEPTION 'Data manifest mismatch: $table';
  END IF;
SQL
  done < "$work/data-manifest"
  printf 'END $$;\n'
}

check_scope() { scope_assertions "$1" | sql -q; }

open_bundle() {
  local archive=$1 expected_hash=$2 compatibility_flag=${3:-} entry mode
  [[ $expected_hash =~ ^[0-9a-f]{64}$ ]] || die 'Expected the independently recorded SHA-256 of the archive.'
  [[ -f $archive && ! -L $archive ]] || die 'Expected a regular archive file.'
  mode=$(stat -c '%a' -- "$archive")
  (( (8#$mode & 077) == 0 )) || die 'Archive must be accessible only to its owner (chmod 600).'
  cp -- "$archive" "$work/bundle.tar"
  [[ $(hash_file "$work/bundle.tar") == "$expected_hash" ]] || die 'Archive checksum mismatch.'
  printf '%s\n' compatibility data-manifest source-id transfer.dump > "$work/expected-entries"
  tar -tf "$work/bundle.tar" | LC_ALL=C sort > "$work/actual-entries"
  cmp -s "$work/expected-entries" "$work/actual-entries" || die 'Unexpected archive contents.'
  for entry in compatibility data-manifest source-id transfer.dump; do
    tar -xOf "$work/bundle.tar" "$entry" > "$work/$entry"
  done
  local source_environment source_system_id extra
  IFS='|' read -r source_environment source_system_id extra < "$work/source-id"
  [[ $source_environment == "$environment" && $source_system_id =~ ^[0-9]{1,20}$ && -z $extra ]] || die 'Invalid source identity or environment.'
  [[ $source_system_id != "$system_id" ]] || die 'Source and target must be different PostgreSQL clusters.'
  validate_manifest
  compatibility_manifest > "$work/current-compatibility"
  cmp -s "$work/compatibility" "$work/current-compatibility" || {
    if [[ $? == 1 && $compatibility_flag == --warn-compatibility ]]; then
      printf '%s\n' 'WARNING: Schema, service versions or migration history differ. Continuing with --warn-compatibility.' >&2
    else
      die 'Schema, service versions or migration history differ.'
    fi
  }
}
