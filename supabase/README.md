# Supabase development

This directory is the version-controlled source of truth for the Supabase database. Do not make schema changes directly in Studio.

## Prerequisites

- [Docker Desktop for Windows](https://docs.docker.com/desktop/setup/install/windows-install/) or another Docker-compatible runtime is installed and running.
- Node.js dependencies have been installed with `npm install`.

### Docker Desktop on Windows

1. Download and install [Docker Desktop](https://docs.docker.com/desktop/setup/install/windows-install/).
2. Start Docker Desktop and wait until the Docker engine is running.
3. To enable local Supabase Logs & Analytics, open **Docker Desktop → Settings → General** and enable **Expose daemon on `tcp://localhost:2375` without TLS**.
4. Apply the settings and restart Docker Desktop.
5. Verify Docker and the analytics endpoint from PowerShell:

```powershell
docker version
Test-NetConnection localhost -Port 2375
Invoke-RestMethod http://localhost:2375/version
```

Supabase local analytics uses this endpoint on Windows so its Vector container can collect Docker logs. See the [Supabase Windows setup guidance](https://supabase.com/docs/guides/local-development/cli/getting-started?queryGroups=platform&platform=windows#running-supabase-locally).

Port 2375 exposes an unauthenticated Docker API with control over Docker and potentially the host. Enable it only on a trusted development machine, keep it blocked from external networks with Windows Firewall, and never expose it through a router, VPN, or public interface. Disable the setting when local analytics is not needed. See the [Docker Desktop security warning](https://docs.docker.com/desktop/settings-and-maintenance/settings/).

## Local workflow

```bash
npm run supabase:start
npm run supabase:reset
npm run supabase:test
npm run supabase:types
```

`supabase:reset` applies every migration and then `seed.sql`. Supabase Studio is available at `http://127.0.0.1:54323`, and local Auth email is available through Mailpit at `http://127.0.0.1:54324`.

After upgrading the Supabase CLI, run `npm run supabase:stop` followed by `npm run supabase:start` to recreate the service containers while keeping local data volumes. Running `supabase:start` against an already running project can leave older containers in place. A mismatched Realtime image can let saves succeed while lists stay stale until reload. If Realtime reports PostgreSQL error `42P10` while subscribing, compare the running container image with the local Realtime version reported by `npx supabase services`.

Local Auth reads [config.toml](config.toml) and the [email templates](../public/auth-email-templates/) directly. After editing a template, run `npm run supabase:stop` and `npm run supabase:start`. Confirmation, recovery and email-change messages use German for Auth language metadata `de` and English otherwise.

### Connect the frontend to local Supabase

After `npm run supabase:start`, retrieve the local frontend values with:

```bash
npm run supabase:status
```

Copy `API_URL` and `ANON_KEY` into the repository-root `.env` file:

```dotenv
VITE_SUPABASE_URL=<API_URL>
VITE_SUPABASE_ANON_KEY=<ANON_KEY>
```

For the default local stack, `API_URL` is normally `http://127.0.0.1:54321`.
The anon key is the browser-safe key. Never copy `SERVICE_ROLE_KEY`, `DB_URL`, or any database password into `.env` or the frontend bundle. Restart Vite after changing `.env`.

### Initial migration layout

The initial database is split into ordered migrations with explicit dependencies:

| Migration                                 | Responsibility                                                                  |
| ----------------------------------------- | ------------------------------------------------------------------------------- |
| `20260719130000_core_schema.sql`          | Extensions, schemas, enum, tables, constraints, and indexes                     |
| `20260719130100_helpers_and_triggers.sql` | Auth profile creation, authorization helpers, summaries, and invariant triggers |
| `20260719130200_rls_and_grants.sql`       | Row Level Security policies and client privileges                               |
| `20260719130300_tracker_rpcs.sql`         | Transactional tracker and membership functions                                  |
| `20260719130400_realtime.sql`             | Realtime publication registration                                               |

Do not reorder these files: each migration assumes the preceding migrations have completed.

The local seed accounts all use password `testpassword123`:

| Account                 | Intended role                      |
| ----------------------- | ---------------------------------- |
| `test@example.com`      | Tracker owner                      |
| `editor@example.com`    | Editor on the public Gen 1 tracker |
| `guest@example.com`     | Guest on the public Gen 1 tracker  |
| `unrelated@example.com` | No memberships                     |

The five tracker IDs and all user IDs are fixed UUIDs so database and frontend
tests remain deterministic. Tracker `30000000-0000-0000-0000-000000000005`
is a deliberately full three-player fixture for testing dense tracker and search
layouts. The fixtures may be loaded locally or through the staging deployment
workflow. They must never be included in a normal hosted database push or
applied to production.

## Automated tests

Run isolated frontend unit tests with:

```bash
npm run test:unit
```

Run the Supabase-backed browser integration tests with:

```bash
npm run test:e2e
```

`test:e2e` deliberately runs `supabase db reset` before Playwright and again afterward so the browser mutations cannot leave dirty fixtures behind. Each reset destroys and recreates all data in the local Supabase stack, applies every migration, and loads `seed.sql`; never point this workflow at staging or production. The runner also restarts the local Kong gateway and waits for Auth health because Docker Desktop can otherwise retain the replaced Auth container's old address after a reset. Start the local stack first and ensure the repository-root `.env` contains the local `VITE_SUPABASE_ANON_KEY` shown by `npm run supabase:status`.

Use `npm run test:e2e:run` to run Playwright against an already prepared local stack without resetting its fixtures. CI starts a disposable stack, explicitly resets and seeds it once, waits for Auth and REST, runs pgTAP, and calls this non-resetting browser command. The workflow stops the stack after the run, including on failure. Auth browser tests use the local test mail inbox on port 54324. Install the browser once per machine with `npx playwright install chromium`.

## Creating and deploying migrations

Create a migration with a descriptive name:

```bash
npm run supabase:migration:new -- add_feature_name
```

For a self-hosted database, pass its encoded connection URL at invocation time. Always inspect a dry run first:

```bash
npm run supabase:db:push:dry-run -- --db-url "<database-url>"
npm run supabase:db:push -- --db-url "<database-url>"
```

Never put database URLs, service-role keys, or exports and reports containing user data in this repository. Do not add `--include-seed` to a normal hosted database push. Production must never receive the seed.

### Automated hosted deployments

Use the [staging runbook](Supabase_Staging.md) or the [production runbook](Supabase_Production.md) for host setup, environment variables, deployment and verification. For host proxy configuration, see [Nginx for Supabase and staging Mailpit](Nginx_Setup.md).

Staging deploys on pushes to `staging` or by manual dispatch and uses the `staging` image tag. Promote releases through a `staging` to `master` pull request, then publish a stable GitHub Release whose tag resolves to a commit reachable from `master`. Production deploys the built image by registry digest. See the [release and cutover notes](../docs/production-operations.md).

Both workflows build the frontend before changing the hosted environment. The environment-bound deployment job applies pending migrations and rolls out the frontend. The protected `production` GitHub Environment gates production deployment and records it in GitHub's deployment history. Keep SSH and database credentials in the corresponding GitHub Environment and remove repository-level copies after configuring both environments.

The migration action checks the database's environment marker, rejects divergent migration history and verifies the exact history after applying pending migrations. Once a migration reaches either hosted database, preserve its SQL file and add a new forward migration for further changes.

### Staging deployment reset

See the [staging release procedure](Supabase_Staging.md#deploy-the-release) for the destructive opt-in reset, seed checks and Mailpit cleanup.
