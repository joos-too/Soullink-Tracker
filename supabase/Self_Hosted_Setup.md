# Self-hosted Supabase with Docker Compose

## Install the host stack

Follow the [Supabase Docker installation guide](https://supabase.com/docs/guides/self-hosting/docker) in the directory chosen for this environment. For the setup-helper distribution used by these runbooks, download the installer, inspect it, then run it:

```bash
curl -fsSL https://supabase.link/setup.sh -o setup.sh
less setup.sh
sh setup.sh
cd supabase-project
docker compose config --services
```

Use the generated stack directory for the commands below. The repository-root Compose file deploys the frontend. If stacks share a Docker host, select distinct project names, host ports and persistent data directories, and check the generated Compose for fixed container names that could collide.

The helper stores generated credentials in the stack configuration. To retrieve them privately, run `sh run.sh secrets` in an operator terminal. Keep its output out of logs and tickets. Set `SUPABASE_PUBLIC_URL`, `API_EXTERNAL_URL`, `SITE_URL` and the mail settings in the generated `.env` using step 2 of the [staging](Supabase_Staging.md) or [production](Supabase_Production.md) runbook.

## Bind Kong HTTP to loopback

In the generated `docker-compose.yml`, replace the existing `ports` list under the Kong service. Preserve the container port and choose an available host port. With host port 8000, the entire list is:

```yaml
ports:
  - "127.0.0.1:8000:8000/tcp"
```

Remove the published Kong HTTPS mapping (typically 8443). The [Nginx virtual host](Nginx_Setup.md#frontend-and-supabase-api) terminates TLS and forwards API and Realtime traffic to the chosen HTTP port.

For an existing stack, validate the effective Compose configuration and recreate Kong after editing its mapping:

```bash
docker compose config --quiet && docker compose up -d --force-recreate kong
docker compose ps kong
```

Expect `127.0.0.1:8000->8000/tcp` for the example. A bare entry such as `8443/tcp` denotes a container port. An address and arrow denote a published mapping. Check that Kong has no mapping on `0.0.0.0` or `[::]`.

## Bind the Supavisor pooler to loopback

Find the pooler service in the generated Compose file. Replace its published port list with loopback bindings. Example with the standard container ports and matching free host ports:

```yaml
ports:
  - "127.0.0.1:5432:5432/tcp"
  - "127.0.0.1:6543:6543/tcp"
```

Port 5432 serves session connections and 6543 serves transaction connections. Preserve the target ports from your distribution if they are parameterized. Set the deployment environment's `SUPABASE_DB_REMOTE_PORT` to the **host-side session port**. The frontend only needs Kong.

For an existing stack, use the service key reported by `docker compose config --services` (the example uses `supavisor`; the container may be named `supabase-pooler`):

```bash
docker compose config --quiet && docker compose up -d --force-recreate supavisor
docker ps --format 'table {{.Names}}\t{{.Ports}}'
```

Expect `127.0.0.1:5432->5432/tcp` and `127.0.0.1:6543->6543/tcp` for this example. For remote administration, substitute the authorized SSH account, host, an available local port and the pooler's host-side session port. Connect the database client to that local port while the tunnel is open.

```bash
ssh -N -o ExitOnForwardFailure=yes -L '127.0.0.1:<local-port>:127.0.0.1:<session-host-port>' '<ssh-user>@<ssh-host>'
```

## Start and verify the stack

On first installation, finish both port edits before starting services. Return to step 3 of the environment runbook to enable its Auth and mail overrides and start the stack with `sh run.sh start`. Mailpit and its [protected inbox](Nginx_Setup.md#staging-mailpit-inbox) are staging-only. Check `docker compose ps` against the Kong and pooler mappings above after startup. Use the environment runbook for database marking, migrations, template activation and end-to-end checks.

When changing public URLs on an existing installation, update the stack's `.env` and run `sh run.sh recreate` during the agreed service window so containers receive the new values. Repeat the port checks and verify Auth links through the public proxy.

## Check hosted Auth settings

After recreating Auth, run this in the host stack directory. It prints only the four named settings from the running container. An unset variable is shown as `<unset>`.

```bash
docker compose exec auth sh -c '
  printf "GOTRUE_MAILER_OTP_EXP=%s\n" "${GOTRUE_MAILER_OTP_EXP-<unset>}"
  printf "GOTRUE_JWT_EXP=%s\n" "${GOTRUE_JWT_EXP-<unset>}"
  printf "GOTRUE_PASSWORD_MIN_LENGTH=%s\n" "${GOTRUE_PASSWORD_MIN_LENGTH-<unset>}"
  printf "GOTRUE_MAILER_SECURE_EMAIL_CHANGE_ENABLED=%s\n" "${GOTRUE_MAILER_SECURE_EMAIL_CHANGE_ENABLED-<unset>}"
'
```

A host `.env` value reaches Auth only when Compose maps it into the service environment. Check the JWT expiry against the stack’s `JWT_EXPIRY` mapping (default `3600`). The [Auth override](docker-compose.auth-settings.yml) sets the password minimum to `8`, sets `GOTRUE_MAILER_SECURE_EMAIL_CHANGE_ENABLED=false`, and leaves the mailer OTP expiry unset. This uses GoTrue's 24-hour default, matching the recovery-link lifetime displayed in Account Settings. New passwords must contain at least eight characters. Existing passwords remain valid. Email-change confirmation goes only to the new address and returns to the frontend `/account` route.

The local CLI’s `config.toml` applies only to local development and sets `minimum_password_length = 8`, `double_confirm_changes = false` and `otp_expiry = 86400`. After updating the hosted Auth override, copy it beside the host Compose file and recreate Auth.

## Hosted authentication email templates

The [email template override](docker-compose.auth-email-templates.yml) loads the confirmation, recovery and email-change templates from `SITE_URL/auth-email-templates/`. Deploy the frontend first and ensure the Auth container can reach the public HTTPS frontend URL. The messages also load the app logo from this URL.

The templates use German when `auth.users.raw_user_meta_data.language` is `de` and English otherwise. The frontend stores the selected language during signup and synchronizes it while authenticated. Recovery emails use the last synchronized language.

## Optional hosted analytics

To enable the logs overlay for this stack, allow capacity for Logflare and Vector, then run:

```bash
sh run.sh config add logs && sh run.sh start
```

Vector collects container logs and forwards them to Logflare. Verify the services with `docker compose ps` and check the Log Explorer in Studio.
