#!/usr/bin/env bash
source "$(dirname -- "${BASH_SOURCE[0]}")/production-copy-common.sh"

[[ $# == 5 || ( $# == 6 && ${6} == --warn-compatibility ) ]] ||
  die 'Usage: import-production.sh COMPOSE_DIR ENVIRONMENT TARGET_SYSTEM_ID INPUT.tar EXPECTED_SHA256 [--warn-compatibility]'
initialize "$1" "$2" "$3"
check_identity
check_migrations
open_bundle "$4" "$5" "${6:-}"
check_scope empty

# Prepare all selected table data before opening the import transaction.
for table in "${tables[@]}"; do
  db pg_restore --data-only --no-owner --no-privileges --file=- --schema="${table%.*}" --table="${table#*.}" < "$work/transfer.dump" > "$work/$table.sql"
done

{
  identity_assertion
  printf 'LOCK TABLE %s IN ACCESS EXCLUSIVE MODE;\n' "$(IFS=,; echo "${tables[*]}")"
  scope_assertions empty
  cat "$work/auth.users.sql" "$work/auth.identities.sql"
  # Auth's registration trigger has created placeholder profiles. No other
  # application rows exist yet. The consent trigger would overwrite history.
  printf '%s\n' 'DELETE FROM public.profiles;' \
    'ALTER TABLE public.profiles DISABLE TRIGGER profiles_stamp_image_consent;'
  cat "$work/public.profiles.sql"
  printf '%s\n' 'ALTER TABLE public.profiles ENABLE TRIGGER profiles_stamp_image_consent;'
  for table in public.trackers public.tracker_members public.tracker_states public.rulesets; do
    cat "$work/$table.sql"
  done
  printf 'SET CONSTRAINTS ALL IMMEDIATE;\n'
  scope_assertions imported
  cat "$copy_dir/production-copy-invariants.sql"
  manifest_assertions
} > "$work/import.sql"

# -f - is necessary for psql's single-transaction option. Do not print row
# data or password hashes from PostgreSQL error contexts to the terminal.
if ! sql --single-transaction -v VERBOSITY=verbose -q -f - < "$work/import.sql" > "$work/import.log" 2>&1; then
  # Only the script's fixed validation messages may be exposed. A COPY error
  # can contain the affected row including Auth credentials or user metadata.
  grep -oE 'ERROR: +[0-9A-Z]{5}:' "$work/import.log" | sort -u >&2 || true
  grep -E 'ERROR: +[0-9A-Z]{5}: (Data manifest mismatch: (auth\.(users|identities)|public\.(profiles|trackers|tracker_members|tracker_states|rulesets))|Unexpected database identity or environment|Auth/profile relationship mismatch|Invalid profile consent timestamp|Missing or unsupported Auth identity|Missing tracker state or owner|Orphaned tracker data or inconsistent ownership|Invalid tracker state, summary or player arrays)$' "$work/import.log" >&2 || true
  die 'Import failed and transaction was rolled back or connection was lost. Keep the target fenced and verify its state before retrying.'
fi
printf 'Import committed with matching table checksums. Keep the target fenced until verification and functional checks pass.\n'
