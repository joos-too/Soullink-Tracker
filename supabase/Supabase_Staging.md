# Staging Supabase setup

1. **Confirm the target.** Record the staging frontend and API DNS names, certificate coverage, Supabase stack directory, frontend deployment directory and available host ports. Replace angle-bracket placeholders throughout. Use a dedicated database, credentials and persistent volumes. The host needs Docker with Compose, SSH, rsync and an HTTPS reverse proxy. Verify the deployment account can transfer the Compose file, write the frontend directory, run Docker and forward a connection to the session pooler.

   The future staging host and domain are open decisions in [#304](https://github.com/joos-too/Soullink-Tracker/issues/304). Confirm the current target with the operator.

2. **Prepare the host stack.** Install the [self-hosted Docker distribution](https://supabase.com/docs/guides/self-hosting/docker) with its setup helper. In the generated Supabase project directory, keep the generated secrets private. Set the following in the stack's `.env`, substituting the actual staging values. Allow the exact frontend recovery URL in Auth.

   ```dotenv
   SUPABASE_PUBLIC_URL=https://<api-host>
   API_EXTERNAL_URL=https://<api-host>/auth/v1
   SITE_URL=https://<frontend-host>
   ADDITIONAL_REDIRECT_URLS=https://<frontend-host>/reset
   ENABLE_EMAIL_AUTOCONFIRM=false
   SMTP_ADMIN_EMAIL=staging@soullink-tracker.invalid
   SMTP_HOST=mailpit
   SMTP_PORT=1025
   SMTP_USER=
   SMTP_PASS=
   SMTP_SENDER_NAME="Soullink Tracker Staging"
   MAILPIT_UI_PORT=8025
   ```

   In the host Compose file, bind Kong HTTP and both Supavisor ports (session and transaction) to `127.0.0.1` on available ports. Remove the host mapping for Kong HTTPS. Configure Nginx with valid certificates, HTTP-to-HTTPS redirects, the frontend upstream at `127.0.0.1:8068` (adjust to `APP_PORT`) and the API upstream at the chosen Kong HTTP port. Forward Host and X-Forwarded-Proto. For `/realtime/v1/`, forward Upgrade and Connection over HTTP/1.1. The [frontend Compose file](../docker-compose.yml) publishes on all interfaces by default; restrict direct access to that port at the host/network boundary. Validate with `nginx -t` before reloading.

   For example, if the default ports are free, the host mappings are `127.0.0.1:8000:8000/tcp` for Kong and `127.0.0.1:5432:5432/tcp`, `127.0.0.1:6543:6543/tcp` for Supavisor. On a shared host, choose distinct host ports and Compose project names for each stack; check for fixed container names in the generated Compose as well. Keep the session port consistent with the workflow setting in step 5.

3. **Configure Auth and mail.** Copy [auth-settings](docker-compose.auth-settings.yml) beside the host's base Compose file. Also copy [mailpit](docker-compose.mailpit.yml).

   ```bash
   sh run.sh config add auth-settings
   sh run.sh config add mailpit
   docker compose config --quiet
   sh run.sh start
   docker compose up -d --force-recreate auth
   docker compose ps
   docker compose exec auth printenv GOTRUE_PASSWORD_MIN_LENGTH
   ```

   Check the published addresses in `docker compose ps` against step 2. Open the configured API hostname over HTTPS and verify Studio access using the generated dashboard credentials. An unauthenticated request to `/auth/v1/` should reach Kong and return HTTP 401.

   Expect `8` from the password-length check. The override leaves `GOTRUE_MAILER_OTP_EXP` commented out. Check the running service before quoting a link lifetime. The local CLI's `config.toml` does not configure hosted Auth.

   Verify Auth sees `mailpit` and `1025` with `docker compose exec auth printenv GOTRUE_SMTP_HOST GOTRUE_SMTP_PORT`. SMTP stays internal. Access the inbox through an SSH tunnel to the loopback UI port or a dedicated TLS proxy with Basic Auth covering every route, including API and WebSocket. Captured messages contain usable recovery links.

4. **Mark the database.** Verify the Compose directory and database identity first. On the intended target (after restore for a move), set the marker through the stack administrator and check it through a fresh connection.

   ```bash
   docker compose exec db psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -c "ALTER DATABASE postgres SET app.environment = 'staging';"
   docker compose exec db psql -U postgres -d postgres -tAc "SELECT current_setting('app.environment', true);"
   ```

   Continue only if the result is exactly `staging`.

5. **Configure the GitHub Environment** named `staging`. Set these variables:

   ```dotenv
   APP_URL=https://<frontend-host>
   APP_PORT=8068
   DEPLOY_PATH=<absolute-staging-frontend-directory>
   SUPABASE_DB_REMOTE_PORT=<host-loopback-session-port>
   VITE_SUPABASE_URL=https://<api-host>
   VITE_SUPABASE_ANON_KEY=<public-anon-or-publishable-key>
   ```

   Store `SSH_HOST`, `SSH_USERNAME`, `SSH_PRIVATE_KEY`, an independently verified `SSH_KNOWN_HOSTS` entry and `SUPABASE_MIGRATION_DB_URL` as environment secrets. For a Supavisor session connection use the following URL with an RFC 3986-encoded password and the stack's exact `POOLER_TENANT_ID`. Port 55432 belongs to the runner's encrypted SSH tunnel. Only the two public Vite values enter the frontend build.

   ```text
   postgresql://postgres:<encoded-password>@127.0.0.1:55432/postgres?sslmode=disable&options=reference%3D<tenant>
   ```

6. <a id="deploy-the-release"></a>**Deploy the release.** The [staging workflow](../.github/workflows/deploy-staging.yml) runs on pushes to `staging` or manually from a selected branch. Pushes and the manual default (`reset_database=false`) preserve data and apply pending migrations.

   **Destructive rehearsal only.** A manual run with `reset_database=true` chooses the [reset action](../.github/actions/reset-staging-database/action.yml) instead. It checks the staging marker, clears managed Auth users, resets the database, reapplies migrations, loads the seed and checks history, fixture counts and seeded email addresses. Mailpit persists separately in `volumes/mailpit`. If a clean inbox is required, clear it separately in the staging inbox after confirming the target.

   The workflow builds tag `staging` first. On the normal [migration path](../.github/actions/deploy-supabase-migrations/action.yml), it verifies the marker and history, runs a dry run, applies pending [migrations](migrations/) and verifies exact history. A database failure stops frontend rollout. On success the [frontend action](../.github/actions/deploy-docker-compose/action.yml) transfers Compose, writes the frontend directory's `.env`, validates, pulls and starts project `staging`. Keep the Supabase stack's secret `.env` in its own directory.

7. **Enable the hosted templates and verify end to end.** After the frontend is serving [confirmation and recovery HTML](../public/auth-email-templates/), verify both files under `SITE_URL/auth-email-templates/` are reachable from Auth. Copy [auth-email-templates](docker-compose.auth-email-templates.yml) beside the host Compose file, then run:

   ```bash
   sh run.sh config add auth-email-templates
   docker compose up -d --force-recreate auth
   ```

   Register a controlled test account, confirm it, sign in and request a password reset. Check the recipient, sender and branded message in Mailpit. Confirm the link uses the staging HTTPS API, redirects to the exact frontend `/reset`, and accepts a new password. Sign in again, open a test tracker and confirm an authorized edit persists after reload and reaches a second signed-in session through Realtime. [PR #326](https://github.com/joos-too/Soullink-Tracker/pull/326) proposes an additional email-change flow and overrides; this runbook covers confirmation and recovery.
