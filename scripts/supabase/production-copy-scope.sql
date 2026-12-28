DO $$
DECLARE
  relation record;
  has_rows boolean;
  mode text := '__MODE__';
  transferred text[] := ARRAY[
    'auth.users', 'auth.identities', 'public.profiles', 'public.trackers',
    'public.tracker_members', 'public.tracker_states', 'public.rulesets'
  ];
BEGIN
  FOR relation IN
    SELECT n.nspname AS schema_name, c.relname AS table_name,
           n.nspname || '.' || c.relname AS qualified_name
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname IN ('auth', 'public', 'private', 'storage')
      AND c.relkind IN ('r', 'p')
  LOOP
    IF relation.qualified_name = ANY (ARRAY['auth.schema_migrations', 'storage.migrations']) THEN
      CONTINUE;
    END IF;
    IF mode <> 'empty' AND relation.qualified_name = ANY (transferred) THEN
      CONTINUE;
    END IF;
    IF mode = 'source' AND relation.qualified_name = ANY (ARRAY[
      'auth.sessions', 'auth.refresh_tokens', 'auth.audit_log_entries',
      'auth.flow_state', 'auth.one_time_tokens', 'auth.mfa_amr_claims', 'auth.mfa_challenges'
    ]) THEN
      CONTINUE;
    END IF;
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM %I.%I)', relation.schema_name, relation.table_name)
      INTO has_rows;
    IF has_rows THEN
      RAISE EXCEPTION 'Unexpected rows outside permitted transfer scope: %', relation.qualified_name;
    END IF;
  END LOOP;

  -- The current transfer has no data-bearing sequences. Fail rather than
  -- silently neglect a future serial/identity column or its sequence position.
  IF EXISTS (
    SELECT 1 FROM pg_depend d
    JOIN pg_class s ON s.oid = d.objid AND s.relkind = 'S'
    JOIN pg_class t ON t.oid = d.refobjid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE d.classid = 'pg_class'::regclass AND d.refclassid = 'pg_class'::regclass
      AND d.deptype IN ('a', 'i') AND n.nspname || '.' || t.relname = ANY (transferred)
  ) THEN
    RAISE EXCEPTION 'Transfer tables now own sequences; extend the transfer scope first';
  END IF;
END $$;
