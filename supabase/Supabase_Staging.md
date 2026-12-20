# Staging Supabase setup

1. **Confirm the target.** Record the staging frontend and API DNS names, certificate coverage, Supabase stack directory, frontend deployment directory and available host ports. Replace angle-bracket placeholders throughout. Use a dedicated database, credentials and persistent volumes. The host needs Docker with Compose, SSH, rsync and an HTTPS reverse proxy. Verify the deployment account can transfer the Compose file, write the frontend directory, run Docker and forward a connection to the session pooler.

   The future staging host and domain are open decisions in [#304](https://github.com/joos-too/Soullink-Tracker/issues/304). Confirm the current target with the operator.

2. **Prepare the host stack.** Follow [Install the host stack](Self_Hosted_Setup.md#install-the-host-stack). In the generated Supabase project directory, keep the generated secrets private. Set the following in the stack's `.env`, substituting the actual staging values. Allow the exact frontend recovery and account URLs in Auth.

   ```dotenv
   SUPABASE_PUBLIC_URL=https://<api-host>
   API_EXTERNAL_URL=https://<api-host>/auth/v1
   SITE_URL=https://<frontend-host>
   ADDITIONAL_REDIRECT_URLS=https://<frontend-host>/reset,https://<frontend-host>/account
   ENABLE_EMAIL_AUTOCONFIRM=false
   SMTP_ADMIN_EMAIL=staging@soullink-tracker.invalid
   SMTP_HOST=mailpit
   SMTP_PORT=1025
   SMTP_USER=
   SMTP_PASS=
   SMTP_SENDER_NAME="Soullink Tracker Staging"
   MAILPIT_UI_PORT=8025
   ```

   Follow the [Kong HTTP](Self_Hosted_Setup.md#bind-kong-http-to-loopback) and [Supavisor pooler](Self_Hosted_Setup.md#bind-the-supavisor-pooler-to-loopback) steps to bind the gateway and database ports to loopback. Configure the HTTPS hosts and Realtime proxy using the [Nginx setup guide](Nginx_Setup.md#frontend-and-supabase-api). The [frontend Compose file](../docker-compose.yml) publishes on all interfaces by default; restrict direct access to that port at the host/network boundary.

3. **Configure Auth and mail.** Copy [auth-settings](docker-compose.auth-settings.yml) beside the host's base Compose file. Also copy [mailpit](docker-compose.mailpit.yml).

   ```bash
   sh run.sh config add auth-settings
   sh run.sh config add mailpit
   docker compose config --quiet
   sh run.sh start
   docker compose up -d --force-recreate auth
   docker compose ps
   ```

   Check the published addresses in `docker compose ps` against step 2. Open the configured API hostname over HTTPS and verify Studio access using this stack’s `DASHBOARD_USERNAME` and `DASHBOARD_PASSWORD`. An unauthenticated request to `/auth/v1/` should reach Kong and return HTTP 401.

   Run the [hosted Auth settings check](Self_Hosted_Setup.md#check-hosted-auth-settings) and verify the password minimum is `8` and secure email change is `false`.

   Verify Auth sees `mailpit` and `1025` with `docker compose exec auth printenv GOTRUE_SMTP_HOST GOTRUE_SMTP_PORT`. SMTP stays internal. Access the inbox through an SSH tunnel to the loopback UI port or the [staging Mailpit Nginx setup](Nginx_Setup.md#staging-mailpit-inbox) for shared, authenticated HTTPS access. Captured messages contain usable recovery links.

4. **Mark the database.** Verify the Compose directory and database identity first. On the intended target (after restore for a move), set the marker through the stack administrator and check it through a fresh connection.

   ```bash
   docker compose exec db psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -c "ALTER DATABASE postgres SET app.environment = 'staging';"
   docker compose exec db psql -U postgres -d postgres -tAc "SELECT current_setting('app.environment', true);"
   ```

   If setting the marker as `postgres` returns “permission denied”, check that the first command uses `supabase_admin`. Verify the result with a fresh `postgres` connection as shown. Continue only if the result is exactly `staging`.

5. **Configure the GitHub Environment** named `staging`. Set these variables:

   ```dotenv
   APP_URL=https://<frontend-host>
   APP_PORT=8068
   DEPLOY_PATH=<absolute-staging-frontend-directory>
   SUPABASE_DB_REMOTE_PORT=<host-loopback-session-port>
   VITE_SUPABASE_URL=https://<api-host>
   VITE_SUPABASE_ANON_KEY=<public-anon-or-publishable-key>
   ```

   Store `SSH_HOST`, `SSH_USERNAME`, `SSH_PRIVATE_KEY`, an independently verified `SSH_KNOWN_HOSTS` entry and `SUPABASE_MIGRATION_DB_URL` as environment secrets.

   To obtain `SSH_KNOWN_HOSTS`, open the staging server's provider console or an existing trusted SSH session and run the following command on the server. Replace `<ssh-host>` with the exact hostname or IP address from `SSH_HOST`.

   ```bash
   awk '{print "<ssh-host>", $1, $2}' /etc/ssh/ssh_host_ed25519_key.pub
   ```

   Copy the entire output line (`<ssh-host> ssh-ed25519 AAAA...`) into the `SSH_KNOWN_HOSTS` environment secret. This also avoids the [Windows OpenSSH ssh-keyscan key exchange bug](https://github.com/PowerShell/Win32-OpenSSH/issues/2140) without changing the server's SSH configuration.

   To obtain `SUPABASE_MIGRATION_DB_URL`, run the following command in the staging Supabase stack directory on the server, using a private terminal to view the generated credentials.

   ```bash
   grep -E '^(POSTGRES_PASSWORD|POOLER_TENANT_ID)=' .env
   ```

   Encode the `POSTGRES_PASSWORD` value according to RFC 3986. If Python 3 is available, this command prompts for the password without echoing the input and prints the encoded value.

   ```bash
   python3 -c 'from urllib.parse import quote; from getpass import getpass; print(quote(getpass("Password: "), safe=""))'
   ```

   Replace `<encoded-password>` with the encoded output and `<tenant>` with the stack's exact `POOLER_TENANT_ID`. The default `your-tenant-id` is valid for a single-tenant stack and can be retained if already configured.

   ```text
   postgresql://postgres:<encoded-password>@127.0.0.1:55432/postgres?sslmode=disable&options=reference%3D<tenant>
   ```

   Save the complete URL as the `SUPABASE_MIGRATION_DB_URL` environment secret. Set the `SUPABASE_DB_REMOTE_PORT` environment variable to the host-side Supavisor session port (typically `5432`). Keep `127.0.0.1:55432` in the URL because the deployment workflow creates the encrypted SSH tunnel to that session port. Only the two public Vite values enter the frontend build.

6. <a id="deploy-the-release"></a>**Deploy the release.** The [staging workflow](../.github/workflows/deploy-staging.yml) runs on pushes to `staging` or manually from a selected branch. Pushes and the manual default (`reset_database=false`) preserve data and apply pending migrations.

   **Destructive rehearsal only.** A manual run with `reset_database=true` chooses the [reset action](../.github/actions/reset-staging-database/action.yml) instead. It checks the staging marker, clears managed Auth users, resets the database, reapplies migrations, loads the seed and checks history, fixture counts and seeded email addresses. Mailpit persists separately in `volumes/mailpit`. If a clean inbox is required, clear it separately in the staging inbox after confirming the target.

   The workflow builds tag `staging` first. On the normal [migration path](../.github/actions/deploy-supabase-migrations/action.yml), it verifies the marker and history, runs a dry run, applies pending [migrations](migrations/) and verifies exact history. A database failure stops frontend rollout. On success the [frontend action](../.github/actions/deploy-docker-compose/action.yml) transfers Compose, writes the frontend directory's `.env`, validates, pulls and starts project `staging`. Keep the Supabase stack's secret `.env` in its own directory.

7. **Enable the hosted templates and verify end to end.** After the frontend is serving [confirmation, recovery and email-change HTML](../public/auth-email-templates/), verify all three files under `SITE_URL/auth-email-templates/` are reachable from Auth. Copy [auth-email-templates](docker-compose.auth-email-templates.yml) beside the host Compose file, then run:

   ```bash
   sh run.sh config add auth-email-templates
   docker compose up -d --force-recreate auth
   ```

   The [hosted template settings](Self_Hosted_Setup.md#hosted-authentication-email-templates) describe template URLs and language selection. Register and confirm a controlled staging account, then sign in. To test recovery:

   1. Note the current Mailpit inbox and submit one password-reset request. Expect exactly one new recovery message matching that request. Check its recipient against the test account and its sender against the configured staging sender.
   2. Inspect the action link in the branded message. Its origin must match the staging Supabase HTTPS origin. URL-decode the `redirect_to` query parameter and compare the full value with `https://<staging-frontend-host>/reset`, using the actual frontend host.
   3. Follow the link. Verify the browser opens the staging frontend’s `/reset` page and that the form accepts a new password.

   Sign in again and request an email change in Account Settings. Verify that only the new address receives a confirmation message, the link returns to the exact frontend `/account` URL, and Account Settings displays the new email after confirmation. Open a test tracker and confirm an authorized edit persists after reload and reaches a second signed-in session through Realtime.
