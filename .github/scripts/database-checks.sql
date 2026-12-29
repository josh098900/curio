-- Read-only checks on a hosted database once its migrations are applied. Each row returned names
-- a check that failed; no row is data, because the deploy logs are public.
begin read only;

-- DB-SCH-02. The full allow-list lives in supabase/tests/schema_guards.test.sql; here, anon's single
-- function and the private helpers, so a platform default that re-granted execute shows here. A new
-- policy helper joins this list and the pgTAP test's in the same change, or the deploy fails.
select 'DB-SCH-02 anon can run a function other than public.health()'
where exists (
  select 1
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'private')
    and has_function_privilege('anon', p.oid, 'execute')
    and p.oid <> 'public.health()'::regprocedure
)
union all
select 'DB-SCH-02 authenticated can run a private function other than the policy helpers, cancel_reason(), now() and raise_error()'
where exists (
  select 1
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'private'
    and has_function_privilege('authenticated', p.oid, 'execute')
    and n.nspname || '.' || p.proname || '(' || oidvectortypes(p.proargtypes) || ')' not in (
      'private.is_participant(uuid)', 'private.is_admin()', 'private.is_blocked(uuid)',
      'private.is_active()', 'private.has_onboarded()', 'private.can_see_host(uuid)',
      'private.cancel_reason(uuid)', 'private.now()', 'private.raise_error(text, jsonb)'
    )
)
union all
select 'DB-SCH-04 anon or authenticated can use the private schema'
where has_schema_privilege('anon', 'private', 'usage')
  or has_schema_privilege('authenticated', 'private', 'usage')
union all
select 'DB-SCH-04 anon or authenticated hold a privilege on a table, view, column or sequence in private'
where exists (
  select 1
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  cross join (values ('anon'), ('authenticated')) as r (rolname)
  where n.nspname = 'private'
    and (
      (c.relkind in ('r', 'p', 'v', 'm', 'f') and (
        has_table_privilege(r.rolname, c.oid,
          'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN')
        or has_any_column_privilege(r.rolname, c.oid, 'SELECT, INSERT, UPDATE, REFERENCES')
      ))
      or (c.relkind = 'S' and has_sequence_privilege(r.rolname, c.oid, 'USAGE, SELECT, UPDATE'))
    )
)
union all
-- The hourly clean-up deletes personal data on time only if it's on and its owner can delete
-- sign-in accounts and Auth's log, which Supabase owns, and rows whose policies would hide them.
select 'DB-JOB-13 the clean-up job is missing or paused'
where not exists (select 1 from cron.job where jobname = 'delete-expired-data' and active)
union all
select 'DB-JOB-12 the clean-up''s owner can''t delete sign-in accounts or Auth''s log, or row security applies to it'
where not exists (
  select 1
  from pg_proc p
  join pg_roles r on r.oid = p.proowner
  where p.oid = to_regprocedure('private.delete_expired_data()')
    and has_table_privilege(r.oid, 'auth.users', 'delete')
    and has_table_privilege(r.oid, 'auth.audit_log_entries', 'delete')
    and r.rolbypassrls
)
union all
-- The seed never runs on a hosted project. Its mark would let a setting move private.now().
select 'The test-clock mark is on the database'
where shobj_description(
  (select d.oid from pg_database d where d.datname = current_database()), 'pg_database'
) = 'curio:test-clock'
union all
select 'The tests schema exists'
where exists (select 1 from pg_namespace where nspname = 'tests')
union all
select 'A test-cast account (@curio.test) exists'
where exists (select 1 from auth.users where lower(email) like '%@curio.test')
union all
-- What reaches the log. A refused write logs its statement, so its parameters, which carry what
-- was submitted, stay out; ordinary and slow statements aren't logged, only migrations' DDL.
select 'log_parameter_max_length_on_error isn''t 0'
where current_setting('log_parameter_max_length_on_error') <> '0'
union all
select 'log_min_error_statement is below error'
where current_setting('log_min_error_statement') not in ('error', 'log', 'fatal', 'panic')
union all
select 'log_statement logs more than DDL'
where current_setting('log_statement') not in ('none', 'ddl')
union all
select 'log_min_duration_statement logs statements'
where current_setting('log_min_duration_statement') <> '-1'
union all
-- PostgREST logs in as authenticator, whose own settings this session doesn't show.
select 'The authenticator role overrides a log setting'
where exists (
  select 1
  from pg_db_role_setting s
  cross join unnest(s.setconfig) as c (setting)
  where s.setrole = 'authenticator'::regrole and c.setting like 'log\_%'
);

rollback;
