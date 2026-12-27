#!/usr/bin/env bash
set -euo pipefail
umask 077

repo=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../../.." && pwd)
scripts="$repo/scripts/supabase"
fixture=$(mktemp -d)
project_prefix="soullink-copy-test-$(date +%s)-$$"
unset COMPOSE_PROJECT_NAME

compose() {
  local side=$1
  shift
  docker compose -p "$project_prefix-$side" -f "$fixture/$side/compose.yaml" "$@"
}
cleanup() {
  for side in source target; do
    if [[ -f $fixture/$side/compose.yaml ]]; then
      compose "$side" down -v --remove-orphans >/dev/null 2>&1 || true
    fi
  done
  rm -rf -- "$fixture"
}
trap cleanup EXIT

psql() {
  local side=$1; shift
  compose "$side" exec -T db psql -X -U supabase_admin -d postgres -v ON_ERROR_STOP=1 "$@"
}
query() { psql "$1" -At -c "$2"; }
expect_failure() {
  local expected=$1; shift
  if "$@" > "$fixture/error" 2>&1; then
    echo "Expected failure: $expected" >&2; exit 1
  fi
  grep -Fq "$expected" "$fixture/error" || { cat "$fixture/error" >&2; exit 1; }
}
assert_empty() {
  [[ $(query target 'select count(*) from auth.users') == 0 ]]
  [[ $(query target 'select count(*) from public.profiles') == 0 ]]
  [[ $(query target 'select count(*) from public.trackers') == 0 ]]
  [[ $(query target "select tgenabled from pg_trigger where tgname='profiles_stamp_image_consent'") == O ]]
}

for side in source target; do
  mkdir "$fixture/$side"
  cat > "$fixture/$side/compose.yaml" <<YAML
name: $project_prefix-$side
services:
  db:
    image: postgres:17
    environment:
      POSTGRES_USER: supabase_admin
      POSTGRES_PASSWORD: disposable-test-password
    command: [postgres, -c, wal_level=logical]
  auth:
    image: postgres:17
    entrypoint: [sleep, infinity]
YAML
  compose "$side" up -d
  ready=false
  for attempt in {1..60}; do
    if query "$side" 'select 1' > /dev/null 2>&1; then ready=true; break; fi
    sleep 1
  done
  [[ $ready == true ]]
  psql "$side" -q < "$scripts/tests/production-copy-fixture.sql"
  for migration in "$repo"/supabase/migrations/*.sql; do
    psql "$side" -q < "$migration"
    version=$(basename "$migration" | cut -d _ -f 1)
    query "$side" "insert into supabase_migrations.schema_migrations values ('$version')" > /dev/null
  done
done

source_id=$(query source 'select system_identifier from pg_control_system()')
target_id=$(query target 'select system_identifier from pg_control_system()')
[[ $source_id != "$target_id" ]]
psql source -q < "$repo/supabase/seed.sql"
psql source -q <<'SQL'
UPDATE public.profiles SET allow_image_loading = true WHERE id = '10000000-0000-0000-0000-000000000001';
UPDATE public.profiles SET image_consent_updated_at = '2025-01-01T10:00:00Z' WHERE allow_image_loading;
INSERT INTO auth.sessions VALUES ('90000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001');
INSERT INTO auth.refresh_tokens(session_id) VALUES ('90000000-0000-0000-0000-000000000001');
SQL

archive="$fixture/transfer.tar"
export_args=("$fixture/source" staging "$source_id" "$archive")
import_args=("$fixture/target" staging "$target_id" "$archive")
expect_failure 'Unexpected database identity' bash "$scripts/export-production.sh" "$fixture/source" production "$source_id" "$archive"
query source "insert into storage.buckets values ('outside-scope')" >/dev/null
expect_failure 'Unexpected rows outside permitted transfer scope' bash "$scripts/export-production.sh" "${export_args[@]}"
query source 'delete from storage.buckets' >/dev/null
bash "$scripts/export-production.sh" "${export_args[@]}"
checksum=$(sha256sum "$archive" | cut -d ' ' -f 1)
expect_failure 'Output already exists' bash "$scripts/export-production.sh" "${export_args[@]}"
expect_failure 'Archive checksum mismatch' bash "$scripts/import-production.sh" "${import_args[@]}" "$(printf '%064d' 0)"
expect_failure 'Archive checksum mismatch' bash "$scripts/import-production.sh" "${import_args[@]}" "$(printf '%064d' 0)" --warn-compatibility
expect_failure 'Source and target must be different' bash "$scripts/import-production.sh" "$fixture/source" staging "$source_id" "$archive" "$checksum"
chmod 644 "$archive"
archive_mode=$(stat -c '%a' -- "$archive")
# Git Bash can report success from chmod without changing the POSIX mode bits.
if (( (8#$archive_mode & 077) != 0 )); then
  expect_failure 'Archive must be accessible only to its owner' bash "$scripts/import-production.sh" "${import_args[@]}" "$checksum"
else
  echo 'Skipping archive mode rejection test because chmod 644 did not expose group or other permissions.' >&2
fi
chmod 600 "$archive"
query target "alter table public.profiles add column schema_drift text" >/dev/null
expect_failure 'Schema, service versions or migration history differ' bash "$scripts/import-production.sh" "${import_args[@]}" "$checksum"
query target 'alter table public.profiles drop column schema_drift' >/dev/null
assert_empty

# Repack a validly checksummed archive with an incorrect table fingerprint to
# force a failure after COPY, and prove that the entire transaction rolls back.
mkdir "$fixture/broken"
tar -xf "$archive" -C "$fixture/broken"
sed -i 's/^auth.users|[0-9]*|/auth.users|999|/' "$fixture/broken/data-manifest"
broken="$fixture/broken.tar"
tar -C "$fixture/broken" -cf "$broken" compatibility data-manifest source-id transfer.dump
broken_checksum=$(sha256sum "$broken" | cut -d ' ' -f 1)
query target 'create role copy_test_manifest_drift nologin' >/dev/null
expect_failure 'Data manifest mismatch: auth.users' bash "$scripts/import-production.sh" "$fixture/target" staging "$target_id" "$broken" "$broken_checksum" --warn-compatibility
assert_empty

bash "$scripts/import-production.sh" "${import_args[@]}" "$checksum" --warn-compatibility
expect_failure 'Schema, service versions or migration history differ' bash "$scripts/verify-production-copy.sh" "${import_args[@]}" "$checksum"
bash "$scripts/verify-production-copy.sh" "${import_args[@]}" "$checksum" --warn-compatibility
query target 'drop role copy_test_manifest_drift' >/dev/null
bash "$scripts/verify-production-copy.sh" "${import_args[@]}" "$checksum"
[[ $(query target 'select count(*) from auth.sessions') == 0 ]]
[[ $(query target 'select count(*) from auth.refresh_tokens') == 0 ]]
[[ $(query target "select count(*) from auth.users where encrypted_password = extensions.crypt('testpassword123', encrypted_password)") == 4 ]]
[[ $(query target "select count(*) from public.profiles where image_consent_updated_at = '2025-01-01T10:00:00Z'") == 1 ]]
[[ $(query target "select tgenabled from pg_trigger where tgname='profiles_stamp_image_consent'") == O ]]
expect_failure 'Unexpected rows outside permitted transfer scope' bash "$scripts/import-production.sh" "${import_args[@]}" "$checksum"
query target "update public.profiles set display_name = 'Changed' where id = '10000000-0000-0000-0000-000000000001'" >/dev/null
expect_failure 'Imported data differs from source manifest' bash "$scripts/verify-production-copy.sh" "${import_args[@]}" "$checksum"
echo 'Production copy integration tests passed.'
