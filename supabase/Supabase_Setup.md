# Supabase setup

- [Staging setup and deployment](Supabase_Staging.md)
- [Production setup and cutover](Supabase_Production.md)
- [Local development, migrations and tests](README.md)

Local Auth reads [config.toml](config.toml) and the [email templates](../public/auth-email-templates/) directly. After editing a template, run `npm run supabase:stop` and `npm run supabase:start`. Confirmation and recovery use German for Auth language metadata `de` and English otherwise.

For optional hosted Logs & Analytics, enable the logs overlay with `sh run.sh config add logs` in the host stack directory, then run `sh run.sh start`. Allow resources for Logflare and Vector.
