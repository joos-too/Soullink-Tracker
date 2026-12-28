#!/usr/bin/env bash
source "$(dirname -- "${BASH_SOURCE[0]}")/production-copy-common.sh"

[[ $# == 4 ]] || die 'Usage: export-production.sh COMPOSE_DIR ENVIRONMENT SOURCE_SYSTEM_ID OUTPUT.tar'
initialize "$1" "$2" "$3"
output=$4
[[ ! -e $output && ! -L $output ]] || die 'Output already exists.'

check_identity
check_migrations
check_scope source
sql -q < "$copy_dir/production-copy-invariants.sql"
compatibility_manifest > "$work/compatibility"
data_manifest > "$work/data-manifest"
validate_manifest
printf '%s|%s\n' "$environment" "$system_id" > "$work/source-id"

table_options=()
for table in "${tables[@]}"; do table_options+=(--table="$table"); done
dump --format=custom --data-only --no-owner --no-privileges "${table_options[@]}" > "$work/transfer.dump"

# The operator has fenced writers. Detect changes during the export anyway.
check_identity
check_migrations
check_scope source
compatibility_manifest > "$work/current-compatibility"
data_manifest > "$work/current-data"
cmp -s "$work/compatibility" "$work/current-compatibility" || die 'Schema or migration history changed during export.'
cmp -s "$work/data-manifest" "$work/current-data" || die 'Data changed during export.'

tar -C "$work" -cf "$work/transfer.tar" compatibility data-manifest source-id transfer.dump
(set -o noclobber; cat "$work/transfer.tar" > "$output")
printf 'Export complete. Record this SHA-256 through a separate trusted channel:\n%s\n' "$(hash_file "$output")"
