#!/usr/bin/env bash
source "$(dirname -- "${BASH_SOURCE[0]}")/production-copy-common.sh"

[[ $# == 5 || ( $# == 6 && ${6} == --warn-compatibility ) ]] ||
  die 'Usage: verify-production-copy.sh COMPOSE_DIR ENVIRONMENT TARGET_SYSTEM_ID INPUT.tar EXPECTED_SHA256 [--warn-compatibility]'
initialize "$1" "$2" "$3"
check_identity
check_migrations
open_bundle "$4" "$5" "${6:-}"
check_scope imported
sql -q < "$copy_dir/production-copy-invariants.sql"
data_manifest > "$work/current-data"
cmp -s "$work/data-manifest" "$work/current-data" || die 'Imported data differs from source manifest.'
printf 'Verified rows and SHA-256 checksums for all transfer tables.\n'
cut -d '|' -f 1,2 "$work/data-manifest"
