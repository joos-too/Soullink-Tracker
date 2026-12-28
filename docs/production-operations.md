# Production releases and hosting migration spike (#304)

## Release contract

Promote staging to master, tag the intended master commit with a version such as `v2.0.0`, then publish a stable GitHub Release for that tag. Pushing the tag alone does not deploy. The release tag must contain this workflow revision for the new behavior. A master merge alone ends deployment only once master contains the new workflow. Publish directly as stable. Editing a prerelease later is outside the published-event contract. GitHub also sends published for prereleases created from drafts. The job checks both boolean flags, the event tag ref and the event commit. It fetches the named remote tag and master, peels annotated tags and checks ancestry before granting access to production configuration. An older reachable commit also qualifies. [GitHub release events](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#release)

Protect master, workflow changes, release creation and matching tags against unauthorized creation, movement or deletion. Tag-selected workflow code is itself a trust boundary. Verify that production environment deployment rules admit the intended **tags** and retain required reviewers. Before approval compare release, SHA, current deployment and migration direction. The event is a snapshot. Moving a tag before validation fails the SHA check if its target changes. Later changes cannot redirect the pinned checkout. Unpublishing a release does not revoke an already validated run. Cancel it before approval.

The shared v3 builder exposes neither an explicit checkout ref nor a digest output. Production uses its underlying Docker build action with the checked-out directory and public frontend configuration. Compose receives the full commit tag plus the registry digest returned by that build. A replacement tag cannot substitute different bytes. Keep the digest available through approval and recovery, especially since staging’s existing shared-package cleanup can expire versions. Record the run, SHA, digest and migration range in the change record. [Shared builder](https://github.com/FreakMediaLP/Workflows/blob/v3/.github/workflows/build-docker.yml) · [Docker build action](https://github.com/docker/build-push-action/tree/v5) · [Digest pulls](https://docs.docker.com/reference/cli/docker/image/pull/#pull-an-image-by-digest-immutable-identifier)

The production group serializes runs without interrupting an active migration. A newer pending run can replace an older pending run. Ordering is not guaranteed. Publish one at a time and reject superseded approvals. Rerunning all jobs validates the original event again and rebuilds. Base images and public configuration can change the resulting digest. Retrying only the failed deploy uses the successful upstream outputs from that run and checks migration history again. After a frontend failure assume migrations may already have committed. Prefer a forward fix on master and a new release. Reverting frontend code requires compatibility with the current schema. An old release is not a database rollback.

## Domain handover before cutover

The maintainers confirmed that Hetzner already holds the registration for `soullink-tracker.de` in Felix’s account. The planned administrative handover moves the registration to Jan’s Hetzner account and records Jan as the registered holder. Hetzner remains the registrar. Schedule this independently of the hosting cutover.

1. **Identify the product and its dependencies.** Felix and Jan first confirm the control panel, whether the registration can move individually, and who controls the authoritative DNS zone and mail service. These details still need verification. Export the current zone, record the delegated nameservers and DNSSEC status (including parent DS records if enabled), and inventory frontend/API targets, MX, SPF, DKIM, DMARC, mailboxes, forwarding and SMTP dependencies. Verify access and scope for each separate product.
2. **Choose the account-transfer procedure.**
   - **Robot to Robot.** Felix selects the domain and creates an internal transfer token valid for seven days. Jan starts the domain transfer in Robot with that token. Felix then confirms the pending transfer in Robot. [Hetzner product migration](https://docs.hetzner.com/de/general/billing-and-account-management/product-migration/#domains)
   - **Standalone konsoleH registration.** In Felix’s account, open **Aktionen → Produktübertragung**, enter Jan’s customer number, select only the registration and generate a transfer key. Jan accepts the key in his account. Felix checks the preflight results and executes the transfer. A domain attached to a webhosting package cannot move individually through this interface. In that case, pause and consult Hetzner before changing or transferring the package. For a Robot/konsoleH handover, check Hetzner’s official cross-panel form and its requirements first. [konsoleH product transfer](https://docs.hetzner.com/de/managed/administration-on-konsoleh/product-transfer-konsoleh/) · [Robot domain FAQ](https://docs.hetzner.com/de/robot/domain-registration-robot/faq/)
3. **Verify ownership and service continuity.** Confirm that Jan’s account lists the registration and carries its billing. Separately verify that the registry holder details name Jan, updating them through the applicable panel or its prescribed holder-change form if needed. Keep frontend/API targets, DNS delegation and mail routing in place throughout the handover. Compare public DNS answers with the baseline and independently check the existing frontend and API over HTTPS and mail delivery through controlled mailboxes. Reconfirm who can administer DNS and mail after the registration moves. Switch production DNS only after both maintainers sign off on the restored service. [Robot domain FAQ](https://docs.hetzner.com/de/robot/domain-registration-robot/faq/) · [konsoleH holder details](https://docs.hetzner.com/de/managed/domain-and-dns/konsoleh-domain-faq/)

## Copying production with a maintenance window

Both maintainers jointly own the cutover and the decision to proceed or roll back. With three current users, they can tolerate up to 14 days of planned downtime over Christmas. Use rehearsal timings to schedule the shortest practical outage, including a rollback margin. The move covers the application database and Supabase Auth. Verify the expected empty Supabase Storage inventory before confirming that scope. Use two disposable stacks with synthetic identities and tracker data to rehearse and record timings, checksums and failures. Disable external network delivery, scheduled jobs and webhooks on the rehearsal target.

| Option                                                      | Decision criterion                                                                                                                                                                                                  |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Logical export and restore under write freeze (recommended) | Portable across hosts, inspectable schema and row checks, simple single-writer boundary. Accept only if the slowest rehearsal plus the rollback margin fits the approved outage.                                    |
| Physical snapshot/base backup                               | Consider for very large self-hosted sources with matching Postgres major, extension binaries and a consistent recoverable volume set. A copy of a live volume alone is insufficient.                                |
| Logical replication plus final catch-up                     | Consider if dump time exceeds the outage budget. Requires replication privileges, replicated identities, DDL/sequence handling and separate Auth/Storage coordination. Rehearse lag and final reconciliation first. |

1. **Inventory and match versions.** Capture Postgres major/minor, collations, extension names/versions, Supabase service image versions, schema owners, roles/grants, policies, functions, triggers, publications and custom schemas. Inventory object buckets/backends and external integrations. Provision compatible services and extensions before restore. Agree on exclusions for provider-managed roles and service bootstrap tables. An incompatible extension or unexplained manifest difference stops cutover. Use a compatible dump client and rehearse the exact versioned restore sequence. [Supabase restore guide](https://supabase.com/docs/guides/self-hosting/restore-from-platform)

   **Bootstrap the same application schema.** Record the source database identity and ordered versions in `supabase_migrations.schema_migrations`. Identify the repository revision containing exactly those applied migrations. On a fresh, isolated target, verify its identity, apply only those versions without a seed, and compare the resulting ledger to the source version for version. Bootstrap creates the target ledger. Exclude the source ledger from the data import. Compare actual schema definitions on both sides, including columns, constraints, functions, triggers, grants and RLS status and policies. Matching migration numbers alone cannot establish schema parity. Separately compare Postgres and installed extensions, then the Auth service versions, Auth table layouts, constraints and credential formats.

   Stop if there is schema drift, missing migration history or a managed-component mismatch. Reconcile or port the differences and repeat the comparison. If the repository cannot reproduce the source, rehearse a separate restore of vetted roles, schema, data and migration history on a fresh target. Account for service-owned objects and verify the resulting ledger exactly once before choosing that route.

2. **Prepare routing and identity.** Record old DNS values and TTL, lower TTL at least one old TTL ahead, provision target certificates, verify canonical app/API names, proxy routes and frontend build variables. Securely provision JWT signing/verification material, API keys, Auth site/redirect allowlists, OAuth callback registrations, SMTP credentials and templates separately. Users may sign in again after the switch. Rehearse a fresh login with the existing identity and verify access to its trackers. Keep service credentials server-side. Test confirmation and recovery using synthetic accounts and a mail sink. Inspect actual link host, HTTPS scheme, redirect destination and sender, including rejection of an unapproved redirect. Verify sender domain SPF/DKIM/DMARC and TLS with controlled mailboxes before enabling delivery. Never send rehearsal mail to copied addresses.
3. **Freeze and capture.** Put the app in maintenance mode, stop workers, cron, mail and hooks, fence direct API, Auth, Storage and database writers, drain active transactions and verify no writes advance during observation. Old tabs and direct API clients bypass a frontend-only freeze. Record UTC freeze time, source identity, migration versions and baseline counts/checksums. Recheck source identity and history against the rehearsal manifest. Retain a separate verified, encrypted recovery backup. For the transfer, take a consistent logical **data-only** export of the required application and Auth rows using the table and dependency inventory verified for these service versions. Preserve user UUIDs, identities and password hashes. Exclude existing sessions, refresh tokens and service bootstrap history. Transfer the access-restricted archive over SSH, record its checksum separately, and remove temporary transfer copies after sign-off. Keep the protected configuration/key inventory separate.
4. **Import Auth before application data.** Verify the target identity, `app.environment` marker, matching ledger and expected starting rows before loading. Keep ingress, mail, hooks and workers disabled. Load through one target connection in a single transaction with psql’s `ON_ERROR_STOP` enabled. Load Auth rows in dependency order, then profiles and remaining application rows. The profile key references `auth.users.id`, and inserting an Auth user fires a trigger that creates a profile. Rehearse how to reconcile those generated profiles with the source profiles, preserving their values and avoiding duplicate inserts.

   Keep triggers active by default. Only if necessary and proven on an isolated fixture, use a controlled transaction-local trigger bypass for the affected import statements. Restore normal trigger behavior before running the checks and committing. Re-enabling triggers does not validate earlier writes. Explicitly assert the relationships and trigger-maintained invariants for every affected table, including missing or duplicate profiles and orphan memberships. Compare sequence state to the source and confirm future allocations cannot collide with imported IDs. Make a failed assertion abort the import and verify the target before retrying, including sequence state. If inventory finds any Storage objects, pause for the maintainers to expand the scope and rehearse copying bucket/object metadata and matching bytes under the same freeze. Verify keys, lengths and content hashes and read through the Storage API. A SQL dump alone misses object bytes.

5. **Sign off before switching.** Compare counts and deterministic ordered checksums per table, sequence high-water marks, FK orphans, UUID joins across users/profiles/members, trackers, JSON state revisions and rulesets. Verify publications and replica identity, then exercise two synthetic clients for Realtime updates, owner/editor writes, public reads and denied guest writes in rehearsal. Test existing synthetic login, recovery, links and RLS. Test object access if the scope expands. Verify the same-version cutover with the matching app revision and migration preflight. Apply newer migrations only in a subsequent normal release workflow after that validation. Skip seeds and resets. Stop on any unexplained difference, restore error or exceeded outage budget.
6. **Switch one writer.** Keep the old database fenced. Switch proxy/DNS and frontend API configuration, check TLS, stale DNS clients, Auth callbacks and read-only probes through the public route. Before opening writes, revert routing and reopen the source if a gate fails. Record the instant target writes open. From the first accepted write, switching back to the stale source loses data. Freeze again, preserve both systems, quantify and reconcile the delta (including Auth and objects) and obtain owner sign-off, or fix forward. Monitor errors, email, subscriptions and write success through TTL expiry. Keep the encrypted rollback copy and fenced source for an approved period, then retire with recorded authorization.

### Execute the same-version data transfer

The three scripts in `scripts/supabase/` run on the respective Linux hosts using Bash, Docker Compose, GNU tar and coreutils. They run PostgreSQL tools inside the existing `db` container via its local socket as `supabase_admin`. The database ports remain private. The `auth` container may be stopped during the freeze but must still exist so its image can be checked. Run the scripts using a trusted operator account with Docker access. Use the same repository migration revision and the same script revision on both hosts.

#### Prepare and rehearse

1. Run `bash scripts/supabase/tests/production-copy.integration.sh` from the repository root on a Docker-enabled machine. It creates two disposable PostgreSQL 17 Compose projects, applies the real application migrations and synthetic seed, and checks export, restore, rollback, schema drift, target identity, archive integrity, consent history, session exclusion and repeat-import rejection. The fixture models the required Auth tables. Separately rehearse with the actual matching Supabase and Auth images, checking sign-in and the other functional gates above.

   For full coverage, run the integration test on Linux with a filesystem that supports POSIX permissions. In Git Bash on Windows, the test reports a skip for the archive mode rejection case if `chmod 644` cannot expose group or other permissions, then continues with the remaining cases.

2. Record both cluster system identifiers on their respective hosts and keep the two values independently in the change record. They must be different. The scripts also require the database name `postgres` and the matching `app.environment` marker (`staging` for a disposable rehearsal or `production` for the real cutover).

   ```bash
   cd /path/to/supabase-project
   docker compose exec -T db psql -X -U supabase_admin -d postgres \
     -c "select current_setting('app.environment', true), system_identifier from pg_control_system();"
   ```

3. Bootstrap the empty target with the same applied migrations, using `supabase db push --dry-run` followed by `supabase db push` against its verified connection, without `--include-seed`. Set the environment marker as documented in [Supabase_Setup.md](../supabase/Supabase_Setup.md). The repository's migration filenames must match the complete database ledger on both hosts. If the deployed database is behind the current repository, place the reviewed transfer scripts alongside the migration files of the matching revision. The scripts require the current canonical tracker state and consent-trigger schema.
4. Take the separate recovery backup, fence all source and target writers and disable mail, workers, jobs and hooks. Keep the target inaccessible to users throughout import and verification. The scripts validate the data at the database boundary, but operators enforce the maintenance window and verify service settings, network fencing and all custom schemas and integrations outside `auth`, `public`, `private` and `storage`.

#### On the old server (Felix)

Run the export from the repository checkout. Substitute the absolute Supabase Compose directory and the previously recorded source system identifier.

```bash
umask 077
mkdir -p "$HOME/soullink-transfer"
chmod 700 "$HOME/soullink-transfer"
SOURCE_ID='<recorded-source-system-identifier>'
ARCHIVE="$HOME/soullink-transfer/transfer.tar"

bash scripts/supabase/export-production.sh \
  /path/to/supabase-project production "$SOURCE_ID" "$ARCHIVE"
```

The script writes a private TAR archive containing a custom-format data-only PostgreSQL dump, the source identity, schema and service compatibility information, migration history, and ordered row counts and SHA-256 fingerprints of the seven transferred tables. It checks the source again after the dump. It refuses to overwrite an existing archive, export an unexpected environment or proceed if it detects unsupported data (including Storage buckets/objects and MFA factors). Existing session, refresh-token, flow and Auth audit data are intentionally outside the import scope. The current transferred tables have no owned sequences. The script stops if that changes.

Record the archive SHA-256 printed by the script in the change record. The archive contains personal data and password hashes in plaintext and is protected by owner-only permissions. Transfer via SSH to Jan's account and keep the archive outside the repository and public web directories. For example, Jan can first create a mode-700 transfer directory on the new host, then Felix can send the file:

```bash
scp -p "$ARCHIVE" jan@new-host:~/soullink-transfer/transfer.tar
```

Share the recorded checksum independently through the change record. Keep the frozen source and the separate recovery backup available.

#### On the new server (Jan)

Use the independently recorded target identifier and source archive SHA-256. The script checks the archive's file permissions, checksum, expected contents, source identity, environment, compatible Auth image, Postgres/extension versions, database schema, role/grant definitions and migration ledger. The target must have no application, Auth user or session rows and no Storage objects. Import occurs in a single transaction with foreign keys, tracker triggers and deferred constraints active. It replaces only the placeholder profiles created by the Auth insert trigger and briefly disables the profile consent timestamp trigger so the original timestamps survive. It recomputes data fingerprints inside the transaction, before commit.

```bash
TARGET_ID='<recorded-target-system-identifier>'
SOURCE_SHA256='<recorded-source-archive-sha256>'
ARCHIVE="$HOME/soullink-transfer/transfer.tar"
chmod 600 "$ARCHIVE"

bash scripts/supabase/import-production.sh \
  /path/to/supabase-project production "$TARGET_ID" "$ARCHIVE" "$SOURCE_SHA256"

bash scripts/supabase/verify-production-copy.sh \
  /path/to/supabase-project production "$TARGET_ID" "$ARCHIVE" "$SOURCE_SHA256"
```

Both commands must succeed before opening traffic. The verifier checks the committed table counts, content fingerprints, Auth/profile relationships, tracker ownership and state invariants again. It reports aggregate row counts only. It must run while the target remains fenced because legitimate changes after cutover will differ from the source snapshot.

To explicitly proceed past a compatibility mismatch, append `--warn-compatibility` after the checksum on both the import and verification commands. Each command prints a warning when the manifests differ. Archive validation, target identity, the repository migration ledger, scope checks, and data fingerprints remain enforced. Rehearse any version mismatch on an isolated target before using this option for a cutover.

If the import fails, leave both servers fenced and check the target before any retry. A SQL failure aborts the transaction, while losing the connection at commit may leave its result uncertain. Re-run the verifier to determine whether the complete import committed. If the target is empty, diagnose the failure and retry only after correcting it. The import refuses to overwrite existing rows. Record the failure and repeat the isolated rehearsal if the source or target schema needs reconciliation. Keep the transfer file available until cutover and recovery sign-off, then remove the plaintext copies on both hosts.

Complete the sign-off and routing procedure above. The scripts do not switch DNS, change production service settings, transfer Storage object bytes or perform application-level login and access tests. Users sign in afresh after cutover.

## Backup and recovery decisions

The maintainers agreed on a recovery point objective of 24 hours and a recovery time objective of four hours to usable service. Keep database backups for 14 days. The Christmas cutover window applies to planned migration downtime. Measure disaster recovery separately, including key retrieval, download, restore, erasure replay, verification and routing.

Production uses a 1 TB Hetzner Storage Box BX11 in Germany for encrypted offsite backups. The data processing agreement covers the Storage Box. The operator is the sole person with project-side access. The backup job uses a dedicated transfer key. [Hetzner BX11](https://www.hetzner.com/de/storage/storage-box/bx11/)

1. **Capture every 12 hours.** A single-instance job takes a consistent DB/Auth dump and recovery manifest. Take an additional verified copy before migrations or infrastructure changes. Exclude ordinary application logs from the job. Inspect optional analytics tables, including Logflare, for embedded logs and exclude their log data where practicable. Rehearse the exclusions to confirm that application and Auth recovery still work.
2. **Encrypt and verify.** Limit local staging to the transfer and verification window. Restrict temporary file access, encrypt before offsite transfer and keep recovery keys separately from the box. Verify size and checksum, mark the set complete last, then clear temporary files. Detect interrupted transfers and clean up stale staging files. Give the production host only its own project-scoped transfer key. Limit recovery access to the maintainers according to their roles and test key recovery. Review whether a compromised uploader could delete existing sets before enabling the job.
3. **Expire and monitor.** Expire complete sets at 14 days and verify actual removal. Start with Storage Box snapshots disabled, including automatic schedules. Deleting an ordinary file leaves copies held in earlier snapshots recoverable. Inventory other host snapshots, exports and replicas for retained dumps or logs. Alert on missed or failed runs, incomplete uploads, capacity, expiry failures and a last verified recovery point approaching 24 hours. Assign a responder and deputy before enabling the job. [Hetzner snapshot behavior](https://docs.hetzner.com/de/storage/storage-box/snapshots/)
4. **Restore monthly.** Restore a selected encrypted set in an isolated environment with outbound mail and hooks disabled. Verify integrity, Auth login, tracker access, migration history and erasure replay. Record backup age, elapsed recovery time, pass/fail against both objectives and any corrective work. Exercise a missing key or corrupt copy in rehearsal.

**Optional personal sharing.** A box can hold private and project files in separate directories with distinct subaccounts and keys. The main account can access every directory. Capacity, box-wide snapshots and availability are shared. Keep private and main-account keys off the production host. Prefer a dedicated project box if governance requires independent administration or if both maintainers need full administrative access without access to private files. Personal sharing remains an option for a separate decision. [Hetzner Storage Box access model](https://docs.hetzner.com/de/storage/storage-box/general/)

### Install and rehearse the maintenance jobs

The [maintenance script](../scripts/supabase/production_maintenance.py) runs on the Linux host with Python 3.11+, Docker Compose, PostgreSQL 17 tools inside the Supabase `db` container, `age`, and an rclone release that supports `copyto --inplace`. The shipped systemd units assume the checkout is at `/opt/soullink-tracker` and the existing Docker operator is named `supabase`. Adjust the units before installation if either differs. Keep the executable checkout, configuration, and staging outside public web directories.

1. Copy [config.example.json](../scripts/supabase/maintenance/config.example.json) to `/etc/soullink-maintenance/config.json`. Set `compose_dir` to the canonical directory containing the running Supabase project's Compose files and `.env`. The maintenance job runs Compose from this directory so relative `COMPOSE_FILE` entries resolve there. Verify that `docker compose config --services` lists `db` from that directory as the timer's operator. Set the independently recorded cluster system identifier. Use `staging` and a separate remote subaccount for rehearsal. Set the database's `app.environment` marker on the independently verified cluster. The production scripts check the marker and system identifier before using the DB. Make the config and credentials readable only by the operator and administrators. Create `/var/lib/soullink-maintenance` with owner `supabase` and mode `0700` for direct runs. Keep this directory off snapshots and other backups.
2. Generate recovery keys on a separate trusted machine and give the production host only the public age recipients file. Store the recovery identities and the protected Supabase settings, credentials, JWT keys, and deployment revision separately. Configure the project's rclone remote in `/etc/soullink-maintenance/rclone.conf` with `type = sftp`, the subaccount's host and user, `port = 22`, `key_file` pointing to its dedicated transfer key, `known_hosts_file` containing the independently verified host key, and `shell_type = none`. Create the empty `production-<system_id>` or `staging-<system_id>` directory under the respective remote root before running the jobs. Keep every other file out of that directory and run only one writer for it. The uploader can delete historical sets within this directory. Review and accept that recovery exposure before installation. Verify snapshots and automatic snapshot schedules are disabled. [rclone SFTP configuration](https://rclone.org/sftp/) · [Hetzner SSH key and host-key guidance](https://docs.hetzner.com/storage/storage-box/general/)
3. Inventory the actual sinks below and configure their retention before enabling deletion. Set the remote and SQL count and byte limits from a representative dry-run. SQL bytes are based on PostgreSQL row sizes. The remote deletion limit counts both encrypted payloads and their completion markers.
4. As the operator, run a capture and both dry-runs in rehearsal. To repeat a preview with the same cutoff, append a past UTC reference time, such as `--at 2026-12-27T12:00:00Z`, to either expiry command. Repeat without `--at` when you apply. Each execution calculates its cutoff once and rechecks scope before deletion. Run the test suite with `SOULLINK_TEST_POSTGRES=1 python3 -B -m unittest discover -s scripts/supabase/tests -p test_production_maintenance.py` on a Docker host. It uses synthetic records in a disposable PostgreSQL 17 Compose project.

   ```bash
   cd /opt/soullink-tracker
   config=/etc/soullink-maintenance/config.json
   python3 scripts/supabase/production_maintenance.py --config "$config" capture
   python3 scripts/supabase/production_maintenance.py --config "$config" status
   python3 scripts/supabase/production_maintenance.py --config "$config" expire
   python3 scripts/supabase/production_maintenance.py --config "$config" logs
   ```

5. Complete an isolated restore and verify actual expiry before enabling the [systemd units](../scripts/supabase/maintenance/systemd). Install the service and timers under `/etc/systemd/system`, run `systemctl daemon-reload`, then enable the four timers with `systemctl enable --now soullink-maintenance@{capture,expire,status,logs}.timer`. Review the next UTC run times using `systemctl list-timers 'soullink-maintenance@*'`. The expiry timers apply deletions. Connect the jobs to [Uptime Kuma and Discord](#monitor-the-timers-with-uptime-kuma-and-discord) and test alert delivery to the responder and deputy. Check Storage Box capacity independently of the project-directory warning threshold. The status timer checks for incomplete uploads, overdue backups, and a recovery point aged 23 hours or more. Check failed jobs in `journalctl -u 'soullink-maintenance@*.service'`. If another job holds the common lock, check its progress and rerun the skipped job when it completes.

The capture job takes a consistent custom-format dump of the `postgres` database, including Auth, application schemas and the migration ledger. It records role definitions without passwords, PostgreSQL and extension versions, and the configured Compose image references. Keep the corresponding image digests, role credentials, environment files, hooks and service configuration in the protected recovery inventory. The job skips Auth audit data and the `_analytics` schema's rows in `postgres`. Logflare's usual separate `_supabase` database is outside the dump. Inventory any custom log schemas before rollout. The job rejects Storage buckets or objects because the corresponding bytes are outside this backup. Keep Storage writes disabled for this deployment unless a coordinated object backup is added. Rehearse the database restore with the deployed images. [PostgreSQL logical backup scope](https://www.postgresql.org/docs/17/app-pgdump.html) · [Supabase self-hosted analytics storage](https://supabase.com/docs/reference/self-hosting-analytics/introduction)

The job encrypts the archive before upload, streams the uploaded ciphertext back to check byte count and SHA-256, then creates the empty `.complete` marker. A usable set has both files. The encrypted file name encodes the UTC capture time and SHA-256. Expiry withdraws markers and removes both files once they reach 14 days at an hourly pass. Unmarked payloads and orphaned markers become eligible after 24 hours. An unknown object or changed listing aborts a deletion pass. Keep the directory exclusive to these jobs. Ordinary exits clear local staging, and the next capture or applied backup expiry clears known staging files left by a crash.

### Monitor the timers with Uptime Kuma and Discord

In the self-hosted Kuma dashboard, create one **Push** monitor per maintenance job and select the existing Discord notification on each monitor. Use zero retries if an explicit failure should alert immediately. The heartbeat intervals allow some time for each job to finish.

| Monitor                 | Job       | Heartbeat interval |
| ----------------------- | --------- | ------------------ |
| Soullink backup capture | `capture` | 46,800 seconds     |
| Soullink backup expiry  | `expire`  | 4,500 seconds      |
| Soullink backup health  | `status`  | 4,500 seconds      |
| Soullink log deletion   | `logs`    | 4,500 seconds      |

Save each monitor, open it again, and copy its **Push URL**. The token is the part of that monitor's URL after `/api/push/`. Use the Kuma address that the production server can reach. Kuma keeps the Discord webhook and sends the notifications. Run Kuma on a separate host if it needs to detect a production host outage. [Uptime Kuma Push endpoint](https://github.com/louislam/uptime-kuma/wiki/Internal-API/6f150dae98532c8b4e2228990505e45cbd5d34e8)

On production, run the following setup as root. The commands assume the timer operator is `supabase`.

```bash
install -d -o root -g supabase -m 0750 /etc/soullink-maintenance/kuma
```

In that directory create `capture.curl`, `expire.curl`, `status.curl`, and `logs.curl`. Each file contains its own monitor's URL up to the first `?`. The helper adds the status and message parameters.

```ini
url = "https://kuma.example.com/api/push/REPLACE_WITH_THIS_MONITORS_TOKEN"
```

Keep the files off Git and treat each URL as a credential. Set their ownership and permissions, then install the helper and the service drop-in:

```bash
chown root:supabase /etc/soullink-maintenance/kuma/{capture,expire,status,logs}.curl
chmod 0640 /etc/soullink-maintenance/kuma/{capture,expire,status,logs}.curl

cat > /usr/local/bin/soullink-kuma-heartbeat <<'SH'
#!/bin/sh
set -eu

job=$1
case "$2" in
  up)
    state=up
    message="$job completed"
    ;;
  result)
    [ "${SERVICE_RESULT:-unknown}" != success ] || exit 0
    state=down
    message="$job failed (${SERVICE_RESULT:-unknown})"
    ;;
  *)
    exit 2
    ;;
esac

exec /usr/bin/curl --disable \
  --config "/etc/soullink-maintenance/kuma/$job.curl" \
  --get --data-urlencode "status=$state" --data-urlencode "msg=$message" \
  --fail --silent --show-error --max-time 10 --output /dev/null
SH
chmod 0755 /usr/local/bin/soullink-kuma-heartbeat

install -d -m 0755 /etc/systemd/system/soullink-maintenance@.service.d
cat > /etc/systemd/system/soullink-maintenance@.service.d/50-kuma.conf <<'UNIT'
[Service]
ExecStartPost=-/usr/local/bin/soullink-kuma-heartbeat %i up
ExecStopPost=-/usr/local/bin/soullink-kuma-heartbeat %i result
UNIT

systemctl daemon-reload
systemctl start soullink-maintenance@status.service
```

Check that **Soullink backup health** is Up in Kuma after a successful status run. The drop-in sends Up after a job succeeds and Down if it fails. An error reaching Kuma is logged by systemd and the job keeps its own result. Kuma can detect a missed heartbeat when it remains reachable and the production host stops sending updates. [systemd service hooks](https://www.freedesktop.org/software/systemd/man/latest/systemd.service.html)

To test the Discord route without failing a real backup or deletion job, create a temporary Push monitor with the same notification and a 90-second heartbeat interval. Put its URL in `test.curl` with the same ownership and permissions. Run these commands separately and wait for Kuma to show each state:

```bash
sudo -u supabase /usr/local/bin/soullink-kuma-heartbeat test up
sudo -u supabase env SERVICE_RESULT=exit-code /usr/local/bin/soullink-kuma-heartbeat test result
```

Confirm that the Down alert reaches the responder and deputy. Send Up again, wait for the heartbeat to expire, and verify that the missed-run alert also arrives. Remove the test monitor and `test.curl` afterward.

The hourly `status` job fails when the latest verified recovery point reaches 23 hours or when backup-directory usage reaches `warn_remote_bytes`. It also checks for incomplete uploads and overdue expiry. If the Storage Box holds data outside the backup directory, monitor whole-box capacity separately.

### Monitor internal Supabase services with Uptime Kuma

When [Uptime Kuma](https://github.com/louislam/uptime-kuma) runs on the same rootless Docker daemon as Supabase, merge this snippet into the Compose file in `~/uptime-kuma`. Kuma keeps its default network and joins the existing `supabase_default` network so it can resolve Supabase container names.

```yaml
services:
  uptime-kuma:
    networks:
      - default
      - supabase_default

networks:
  supabase_default:
    external: true
```

Apply the change with `docker compose up -d uptime-kuma` from the Kuma Compose directory.

Use the table as a starting point. Before adding the monitors, check the running Supabase stack with `docker compose ps` and compare the container names, ports, and health paths with its Compose configuration. Confirm the public API hostname, API keys, database name, and tenant IDs against the active deployment. Repeat the check after a stack upgrade.

| Monitor   | Kuma type  | Target and settings                                                                                                                                                                 |
| --------- | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Envoy     | TCP Port   | Host `supabase-envoy`, port `8000`.                                                                                                                                                 |
| Auth      | HTTP(s)    | GET `https://supabase.soullink-tracker.de/auth/v1/health` with the full public API key in the `apikey` header.                                                                      |
| REST      | HTTP(s)    | GET `https://supabase.soullink-tracker.de/rest/v1/trackers?select=id&limit=0` with the same `apikey` header.                                                                        |
| Storage   | HTTP(s)    | GET `https://supabase.soullink-tracker.de/storage/v1/version`.                                                                                                                      |
| Realtime  | HTTP(s)    | GET `http://realtime-dev.supabase-realtime:4000/api/tenants/realtime-dev/health` with `Authorization: Bearer <ANON_KEY-JWT>`. Use the legacy anon JWT for this direct health check. |
| Studio    | HTTP(s)    | GET `http://supabase-studio:3000/api/platform/profile`.                                                                                                                             |
| Analytics | HTTP(s)    | GET `http://supabase-analytics:4000/health` using plain HTTP. Expect status `200`.                                                                                                  |
| Postgres  | PostgreSQL | `postgres://kuma_monitor:<password>@supabase-db:5432/postgres` with query `SELECT 1`.                                                                                               |
| Supavisor | PostgreSQL | `postgres://kuma_monitor.<tenant-id>:<password>@supabase-pooler:6543/postgres` with query `SELECT 1`. Use the active `POOLER_TENANT_ID` for `<tenant-id>`.                          |

#### Set up and verify the Kuma database role

The Postgres and Supavisor monitors both run `SELECT 1`. Use a dedicated `kuma_monitor` login with `CONNECT` on the monitored database, no role memberships, and no grants on application or Auth objects. From the Supabase Compose directory, open an admin session.

```bash
docker compose exec db psql -X -U supabase_admin -d postgres
```

For a new installation, run `CREATE ROLE kuma_monitor;` first. Run the following in `psql` for both new and existing roles.

```sql
ALTER ROLE kuma_monitor
  LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT;

GRANT CONNECT ON DATABASE postgres TO kuma_monitor;

SELECT granted.rolname AS granted_role
FROM pg_auth_members AS membership
JOIN pg_roles AS granted ON granted.oid = membership.roleid
WHERE membership.member = 'kuma_monitor'::regrole;
```

Expect zero rows from the membership query. If it returns a membership, revoke it with `REVOKE role_name FROM kuma_monitor;` using the listed role name. Use `\password kuma_monitor` to set or rotate the password interactively, then update both monitors in Kuma. The tenant suffix belongs in the Supavisor connection string. [PostgreSQL role attributes](https://www.postgresql.org/docs/17/role-attributes.html), [Supavisor connection settings](https://supabase.com/docs/guides/self-hosting/accessing-postgres)

Run these checks in the admin session. Expect `SELECT 1` to succeed and both table queries to fail with `permission denied`. The table checks return no rows even if a grant is present.

```sql
SET ROLE kuma_monitor;
SELECT 1;
SELECT * FROM public.trackers LIMIT 0;
SELECT * FROM auth.users LIMIT 0;
RESET ROLE;
```

If either table query succeeds, inspect its grants with `\dp public.trackers` or `\dp auth.users` and remove unnecessary grants to `kuma_monitor`. Grants to `PUBLIC` apply to every role, so review their effect on other Supabase services before changing them. Then confirm that both Kuma monitors pass a fresh check to verify actual authentication and query execution on both paths. [PostgreSQL privileges](https://www.postgresql.org/docs/17/ddl-priv.html)

### Restore an encrypted set

1. Select the payload with a matching `.complete` marker. Download it with the recovery account to a private, unsnapshotted directory. Verify the SHA-256 against the digest in its name before decrypting. Run `age --decrypt --identity /secure/recovery-key --output backup.tar "$archive"` and extract into an empty mode-700 directory with a restrictive umask. Expect `database.dump`, `roles.sql`, and `manifest.json`.
2. Match the database and service images to the recorded revision. Build a disposable network and blank PostgreSQL database with the matching Supabase extension binaries, no public ingress, and outbound mail, hooks and jobs blocked. Review `roles.sql` against the cluster's bootstrap roles, create missing roles and reconcile memberships and attributes. Provision service credentials from the recovery inventory. Use the reviewed superuser and run `pg_restore --exit-on-error --single-transaction --dbname="$isolated_database" database.dump`. Keep role ownership and ACLs. Use an empty target so the dump can create the managed schemas and their migration histories. Recreate required settings and service infrastructure outside the dump using the protected inventory.
3. Replay the protected erasure record before starting services that could send or expose data. Check application and Auth migration history, login, owner/editor tracker access, read-only access and Realtime against the restored instance. Confirm the erased synthetic account and its in-scope records are absent and an unaffected tracker still works. Record elapsed recovery time and backup age, and clear the decrypted copies after verification. Repeat monthly and after relevant Supabase, storage, key or topology changes.

## Log expiry and personal-data erasure

The agreed retention for project-controlled operational logs is seven days from the event, including rotated copies. Inventory Postgres server/audit logs, Auth, PostgREST, Storage, Realtime, Kong, Docker stdout/stderr and its logging driver, frontend and reverse-proxy Nginx access/error logs, optional Vector/Logflare sinks and tables, host journal, SSH/security events, monitoring, hosting and SMTP delivery logs. Record who controls each sink, its copies, fields and actual expiry. Exclude credentials, token-bearing URLs or headers and unnecessary personal data at collection. Exclude logs from backups and snapshots wherever practicable.

Use native rotation and expiry for each sink. For Docker, cap driver size/count and test age under both low and high traffic. For Nginx, rotate, reopen and expire closed files. Check event age in retained files, journals and downstream sinks after rotation. If records survive seven days, adjust the sink and retest. Keep active files, database volumes, WAL and any specifically authorized incident hold outside routine file cleanup.

### Docker, Nginx and the host journal

Production sets `journald` as the **rootless Docker daemon's default logging driver**. This configuration lives outside the deployed Compose files, so new containers inherit it across releases. A service-level logging setting takes precedence over the daemon default. [Docker logging driver configuration](https://docs.docker.com/engine/logging/configure/)

Log in as the production user that owns the rootless daemon. Run the Docker and user-service commands without `sudo`. Check `systemctl --user cat docker.service` for a custom `--config-file` path and use that path if present. Otherwise, edit the standard rootless daemon configuration:

```bash
config="${XDG_CONFIG_HOME:-$HOME/.config}/docker/daemon.json"
mkdir -p "$(dirname "$config")"
nano "$config"
```

For a new file, use the JSON below. For an existing file, merge the `log-driver` setting and keep the other daemon settings. Remove incompatible options such as `max-size` and `max-file` from the daemon's `log-opts` when switching from `json-file`.

```json
{
  "log-driver": "journald"
}
```

Validate the file before restarting the **user daemon** in a maintenance window. Set `config` to the actual path if the service uses a custom file. The inspection targets the rootless socket directly:

```bash
dockerd --validate --config-file "$config" &&
  systemctl --user restart docker.service &&
  docker --host "unix://${XDG_RUNTIME_DIR:-/run/user/$(id -u)}/docker.sock" info \
    --format 'driver={{.LoggingDriver}} security={{json .SecurityOptions}}'
```

Expect `driver=journald` and a rootless entry in the security options. Existing containers retain their original driver. Recreate affected services in an approved window using the existing Compose projects and verify both the Supabase and tracker stacks:

```bash
docker compose ps -q |
  xargs -r docker inspect --format '{{.Name}} {{.HostConfig.LogConfig.Type}}'
```

Run the check from each project's directory as the daemon owner. Confirm that project containers show `journald` and that recent entries arrive in the host journal. Check old file-based copies and stopped containers with the previous driver. [Docker daemon config paths](https://docs.docker.com/engine/daemon/#configuration-file) · [Rootless Docker service and socket](https://docs.docker.com/engine/security/rootless/tips/) · [Docker journald driver](https://docs.docker.com/engine/logging/drivers/journald/)

Prefer stderr/stdout for PostgreSQL and containerized Nginx. For remaining file sinks, use that service's reviewed native rotation and reopening configuration. Keep authorized incident excerpts in a separate restricted location with an assigned expiry.

On a host approved for this journal-wide policy, install [60-soullink-retention.conf](../scripts/supabase/maintenance/60-soullink-retention.conf) under `/etc/systemd/journald.conf.d`. Restart journald and verify the merged configuration, retention and available disk capacity under low and high traffic. The drop-in caps a file's time span at one hour and requests six-day retention, allowing headroom for rotation. It disables journal forwarding to syslog. Check rsyslog inputs, Vector, and all other independent consumers for additional copies. The native policy affects host records too, including SSH events stored in the same journal. [Docker journald driver](https://docs.docker.com/engine/logging/drivers/journald/) · [systemd journal retention settings](https://www.freedesktop.org/software/systemd/man/latest/journald.conf.html)

### Host Nginx and duplicate syslog copies

The production host's Nginx reverse proxy sends access and error logs to journald via `/dev/log`. Check that the socket resolves to `/run/systemd/journal/dev-log` and that a test message reaches the journal. List the active log destinations and the files that define them:

```bash
readlink -f /dev/log
sudo logger --socket /dev/log -t nginx_socket_test 'Nginx journal socket test'
sudo journalctl -t nginx_socket_test --since '5 minutes ago' --no-pager

sudo nginx -T 2>&1 | awk '
  /^# configuration file / { file = $0 }
  /^[[:space:]]*(access_log|error_log)[[:space:]]/ { print file; print $0 }
'
```

In `/etc/nginx/nginx.conf`, replace the existing global `error_log` and the file-based `access_log` under `http` with these directives, keeping each in its original block. Review any `server` or `location` overrides for additional destinations. Nginx can write to several destinations on the same configuration level. The `nohostname` option omits the hostname from the local message header so the access entries can be selected by the `nginx_access` journal tag on this host. [Nginx syslog configuration](https://nginx.org/en/docs/syslog.html) · [Nginx access log destinations](https://nginx.org/en/docs/http/ngx_http_log_module.html#access_log)

```nginx
error_log syslog:server=unix:/dev/log,tag=nginx_error,nohostname error;
access_log syslog:server=unix:/dev/log,tag=nginx_access,nohostname combined;
```

```bash
sudo nginx -t && sudo systemctl reload nginx
```

The production probe also appeared in `/var/log/syslog`, so production uses a scoped rsyslog filter. Confirm journal delivery with the probe below before changing rsyslog on a new host. Place this rule in `/etc/rsyslog.d/10-nginx-journal-only.conf` and ensure it loads before the local syslog file action:

```rsyslog
if ($programname == "nginx_access" or $programname == "nginx_error") then {
    stop
}
```

The rule stops further rsyslog processing for these two tags. If an intentional remote forwarding route must be preserved, exclude the tags from the local file action instead. Validate the rules and restart rsyslog. [rsyslog action order and `stop`](https://docs.rsyslog.com/doc/configuration/actions)

```bash
sudo rsyslogd -N1 && sudo systemctl restart rsyslog
```

Verify from a root shell with a fresh probe. Use the actual host listener address if Nginx binds to an address other than loopback. Run the file search directly in the root shell so `sudo` does not log the search command containing the probe.

```bash
domain=soullink-tracker.de
probe="/__journal_probe_$(date +%s)"

curl -sS -o /dev/null -w '%{http_code}\n' \
  --resolve "$domain:443:127.0.0.1" "https://$domain$probe"

journalctl -t nginx_access --since '5 minutes ago' --no-pager |
  grep -F -- "$probe"

grep -HF -- "$probe" /var/log/nginx/*.log /var/log/syslog 2>/dev/null
```

The production check returned the request under `nginx_access` and found no matching file copy. If the tagged journal lookup misses a new probe, search the journal without `-t` and review the effective Nginx settings and socket. If `lsof` is available, check for old open file destinations with `lsof -nP -c nginx | grep '/var/log/nginx/'`. Verify historical file expiry separately. A fresh probe checks where new logs go.

### Auth and Logflare database logs

The hourly `logs` job uses an event-time cutoff of six days and 23 hours, with one hour of headroom for its schedule. It always includes `auth.audit_log_entries.created_at`. If Logflare is active, inventory its exact PostgreSQL event tables and list each `_analytics.<table>` in `logflare_tables`; choose the verified `logflare_database` (`_supabase` or `postgres`). Replace an empty allowlist before enabling if the deployment has those sinks. Each Logflare table must have an `event_message` column and a `timestamp` column containing either Unix microseconds (`bigint`) or UTC wall-clock time (`timestamp without time zone`, as used by Logflare 1.56). Allowlist the source table for each log stream. For partitioned tables, list the parent only. The job previews counts, sizes and oldest candidate times and applies each database's deletions transactionally. A missing table, missing or unsupported event timestamp, lock timeout or exceeded limit fails the job. Verify the oldest remaining event in each sink after an applied run, and repeat the inventory when a new source is added. For other Logflare backends, configure and verify the backend's native expiry. [Supabase Auth audit logs](https://supabase.com/docs/guides/auth/audit-logs) · [Logflare 1.56 PostgreSQL event encoding](https://raw.githubusercontent.com/Logflare/logflare/v1.56.0/lib/logflare/backends/adaptor/postgres_adaptor/pg_repo.ex) · [Logflare integer event timestamp layout](https://docs.logflare.app/backends/postgres/)

Rehearse cleanup on disposable fixtures for expired, recent, active, held, symlinked and unexpected-path entries. Dry-run with a fixed UTC cutoff, allowlisted canonical paths or sink IDs and count/byte limits. Review candidate counts, ages and sizes. Abort on an unexpected target or excessive scope, revalidate before deletion and report aggregate results. Confirm expiry at the destination.

Hetzner publishes retention periods for Storage Box access logs of 14 days on the host and one year in log storage. The privacy draft attributes those periods to Hetzner. Seek confirmation from Hetzner if an individual agreement differs from the published terms or a product-specific audit record is needed. [Hetzner data protection documentation](https://docs.hetzner.com/de/general/company-and-policy/data-protection-at-hetzner/#logdateien-bei-storage-box-und-storage-share)

For a valid erasure request, promptly remove the affected live data. Assess selective deletion from each surviving backup. If it cannot be performed safely, document the specific reason and safeguards, restrict the copy to disaster recovery and verify its scheduled expiry. Keep a protected minimal deletion record separately from the affected backup, with only the identifier, scope and timing needed to reapply the deletion. Retire that record once all affected copies have expired and the record is no longer needed. On every restore, replay applicable deletions in isolation and verify affected Auth and application records are absent before allowing traffic, jobs, mail or replication. In the monthly drill, restore a backup taken before a synthetic user's erasure and verify that user's data stays erased while an unaffected tracker remains usable. Record the outcome without copying personal data into the drill report. [Bavarian data protection commissioner, section 12.5](https://www.datenschutz-bayern.de/tbs/tb30/k12.html) · [GDPR, Articles 5, 17, 28 and 32](https://eur-lex.europa.eu/eli/reg/2016/679/oj/de)
