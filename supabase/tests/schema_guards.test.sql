-- Schema guards: the fitness functions that read the system catalogue. They cover the schemas Curio's migrations own, public and private.
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

-- DB-SCH-02's allow-list. Add each function in the change that creates it: the public RPC
-- functions, and the private functions that RLS policies, views and caller-rights SQL functions
-- call. Those run as the caller, so authenticated needs the right to run them, but it still
-- can't call them, because it can't use the private schema (DB-SCH-04). Anon runs only
-- public.health(), which reads nothing and returns true for the health check.
create temporary table allow_list (signature text primary key);

insert into allow_list (signature) values
  ('public.my_profile()'),
  ('public.my_verification()'),
  ('public.complete_onboarding(text, boolean, boolean, text)'),
  ('public.update_profile(text, text, text, text[], text)'),
  ('public.create_activity(uuid, jsonb, jsonb, text, uuid)'),
  ('public.update_activity(uuid, jsonb)'),
  ('public.cancel_activity(uuid, text)'),
  ('public.activity_public_summary(uuid)'),
  ('public.activity_details(uuid)'),
  ('public.my_plans()'),
  ('public.join_activity(uuid)'),
  ('public.leave_activity(uuid)'),
  ('public.nearby_activities(double precision, double precision, double precision, jsonb, jsonb, integer)'),
  ('public.apply_hostel(jsonb)'),
  ('public.my_hostel_applications()'),
  ('private.is_participant(uuid)'),
  ('private.is_admin()'),
  ('private.is_active()'),
  ('private.has_onboarded()'),
  ('private.is_blocked(uuid)'),
  ('private.can_see_host(uuid)'),
  ('private.cancel_reason(uuid)'),
  ('private.now()'),
  ('private.raise_error(text, jsonb)');

select is_empty(
  $$
    select n.nspname || '.' || c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity
  $$,
  'DB-SCH-01 every table in public has RLS enabled'
);

-- A view runs with its owner's rights, which skip RLS, unless it's security_invoker.
-- Materialized views and foreign tables can't have RLS at all.
select is_empty(
  $$
    select n.nspname || '.' || c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and (
        c.relkind in ('m', 'f')
        or (c.relkind = 'v' and not exists (
          select 1
          from unnest(c.reloptions) as option
          where option ~* '^security_invoker=(true|on|yes|1)$'
        ))
      )
  $$,
  'DB-SCH-01 every view in public runs as the caller, and there''s no materialized view or foreign table'
);

select set_eq(
  $$
    select n.nspname || '.' || p.proname || '(' || oidvectortypes(p.proargtypes) || ')'
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private') and has_function_privilege('anon', p.oid, 'execute')
  $$,
  $$ values ('public.health()') $$,
  'DB-SCH-02 anon can run only public.health()'
);

select set_eq(
  $$
    select n.nspname || '.' || p.proname || '(' || oidvectortypes(p.proargtypes) || ')'
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private') and has_function_privilege('authenticated', p.oid, 'execute')
  $$,
  'select signature from allow_list',
  'DB-SCH-02 authenticated can run exactly the allow-list'
);

-- Full signatures, so an overload such as is_blocked(uuid, uuid), which could ask about someone
-- other than the caller, can't join the list under a known name.
select is_empty(
  $$
    select signature
    from allow_list
    where signature like 'private.%'
      and signature not in (
        'private.is_participant(uuid)', 'private.is_admin()', 'private.is_blocked(uuid)',
        'private.is_active()', 'private.has_onboarded()', 'private.can_see_host(uuid)',
        'private.cancel_reason(uuid)', 'private.now()', 'private.raise_error(text, jsonb)'
      )
  $$,
  'DB-SCH-02 in private, the allow-list holds only the policy helpers, cancel_reason(), now() and raise_error()'
);

select is_empty(
  $$
    select n.nspname || '.' || p.proname || '(' || oidvectortypes(p.proargtypes) || ')'
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private') and p.prosecdef
      and not coalesce('search_path=""' = any (p.proconfig), false)
  $$,
  'DB-SCH-03 every security definer function has an empty search_path'
);

-- PostgREST reads the exposed schemas from its own settings, outside the database, so this
-- checks what keeps private out of the Data API even if a setting exposed it: the API's
-- roles can't use the schema.
select has_schema('private', 'DB-SCH-04 the private schema exists');

select is_empty(
  $$
    select r.rolname::text
    from pg_roles r
    cross join pg_namespace n
    where r.rolname in ('anon', 'authenticated') and n.nspname = 'private'
      and has_schema_privilege(r.rolname, n.oid, 'usage')
  $$,
  'DB-SCH-04 anon and authenticated can''t use the private schema'
);

-- Policies and caller-rights functions reach private objects by their id, without using the
-- schema, so a stray grant on one would be readable through them.
select is_empty(
  $$
    select r.rolname || ': ' || privilege || ' on ' || c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    cross join (values ('anon'), ('authenticated')) as r (rolname)
    cross join unnest(array[
      'SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER', 'MAINTAIN'
    ]) as privilege
    where n.nspname = 'private' and c.relkind in ('r', 'p', 'v', 'm', 'f')
      and has_table_privilege(r.rolname, c.oid, privilege)
    union all
    select r.rolname || ': ' || privilege || ' on a column of ' || c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    cross join (values ('anon'), ('authenticated')) as r (rolname)
    cross join unnest(array['SELECT', 'INSERT', 'UPDATE', 'REFERENCES']) as privilege
    where n.nspname = 'private' and c.relkind in ('r', 'p', 'v', 'm', 'f')
      and has_any_column_privilege(r.rolname, c.oid, privilege)
    union all
    select r.rolname || ': ' || privilege || ' on ' || c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    cross join (values ('anon'), ('authenticated')) as r (rolname)
    cross join unnest(array['USAGE', 'SELECT', 'UPDATE']) as privilege
    where n.nspname = 'private' and c.relkind = 'S'
      and has_sequence_privilege(r.rolname, c.oid, privilege)
  $$,
  'DB-SCH-04 anon and authenticated hold no privilege on any table, view, column or sequence in private'
);

-- An index serves a foreign key when its leading columns are the key's columns. A partial
-- index doesn't count, because it misses the rows outside its condition.
select is_empty(
  $$
    select n.nspname || '.' || c.relname || ' (' || array_to_string(array(
      select a.attname
      from unnest(con.conkey) with ordinality as k (attnum, ord)
      join pg_attribute a on a.attrelid = con.conrelid and a.attnum = k.attnum
      order by k.ord
    ), ', ') || ')'
    from pg_constraint con
    join pg_class c on c.oid = con.conrelid
    join pg_namespace n on n.oid = c.relnamespace
    where con.contype = 'f' and n.nspname in ('public', 'private')
      and not exists (
        select 1
        from pg_index i
        where i.indrelid = con.conrelid and i.indpred is null
          and (i.indkey::int2[])[0:cardinality(con.conkey) - 1] @> con.conkey
      )
  $$,
  'DB-SCH-07 every foreign key has an index that starts with its columns'
);

-- DB-SCH-08: the error-code fitness function. Functions raise errors only through
-- private.raise_error, with a literal code from its own list, so the database and the contracts
-- package share one list (UT-ERR-01 compares them). Only whole-line comments are left out of the
-- scan, so text after "--" inside a string can't hide anything.
select is_empty(
  $$
    select n.nspname || '.' || p.proname
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private') and p.prokind in ('f', 'p')
      and p.oid <> 'private.raise_error(text, jsonb)'::regprocedure
      and regexp_replace(pg_get_functiondef(p.oid), '^[ \t]*--[^\n]*', '', 'gn') ~* '\m(raise|assert)\M'
  $$,
  'DB-SCH-08 no function raises an error itself, by raise or assert: each goes through private.raise_error'
);

-- raise_error itself raises in exactly four places, all its own: the unknown code, the refused
-- details, and the error with and without details.
select is(
  (select count(*)::integer
   from pg_proc p,
     regexp_matches(regexp_replace(p.prosrc, '^[ \t]*--[^\n]*', '', 'gn'), '\m(raise|assert)\M', 'gi') as m
   where p.oid = 'private.raise_error(text, jsonb)'::regprocedure),
  4,
  'DB-SCH-08 raise_error raises in exactly its four places'
);

select is_empty(
  $$
    with codes as (
      select (regexp_matches(p.prosrc, $re$when '([A-Z_]+)' then '[0-9]{3}'$re$, 'g'))[1] as code
      from pg_proc p
      where p.oid = 'private.raise_error(text, jsonb)'::regprocedure
    ),
    bodies as (
      select n.nspname || '.' || p.proname as function_name,
        regexp_replace(pg_get_functiondef(p.oid), '^[ \t]*--[^\n]*', '', 'gn') as body
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('public', 'private') and p.prokind in ('f', 'p')
        and p.oid <> 'private.raise_error(text, jsonb)'::regprocedure
    )
    select b.function_name || ' raises ' || m[1]
    from bodies b, regexp_matches(b.body, $re$raise_error"?\s*\(\s*'([^']*)'$re$, 'g') as m
    where m[1] not in (select code from codes)
    union all
    select b.function_name || ' calls raise_error without a literal code'
    from bodies b
    where (select count(*) from regexp_matches(b.body, $re$raise_error"?\s*\($re$, 'g'))
      <> (select count(*) from regexp_matches(b.body, $re$raise_error"?\s*\(\s*'$re$, 'g'))
  $$,
  'DB-SCH-08 every call to raise_error names one of its codes, as a literal'
);

-- A policy that raised would turn "row hidden" into an error that shows the row exists.
select is_empty(
  $$
    select schemaname || '.' || tablename || ': ' || policyname
    from pg_policies
    where coalesce(qual, '') ~ 'raise_error' or coalesce(with_check, '') ~ 'raise_error'
    union all
    select schemaname || '.' || viewname
    from pg_views
    where schemaname in ('public', 'private') and definition ~ 'raise_error'
  $$,
  'DB-SCH-08 no policy or view raises an error: they only filter'
);

-- Nor through a function it calls.
select is_empty(
  $$
    select distinct d.classid::regclass::text || ' calls ' || d.refobjid::regprocedure::text
    from pg_depend d
    join pg_proc p on p.oid = d.refobjid
    where d.classid in ('pg_policy'::regclass, 'pg_rewrite'::regclass)
      and d.refclassid = 'pg_proc'::regclass
      and p.oid <> 'private.raise_error(text, jsonb)'::regprocedure
      and p.prokind = 'f' and pg_get_functiondef(p.oid) ~ 'raise_error'
  $$,
  'DB-SCH-08 no policy or view calls a function that raises an error'
);

-- An extension's objects take its schema's grants, and some extensions grant to everyone
-- themselves, so none may sit beside Curio's own objects.
select is_empty(
  $$
    select e.extname::text
    from pg_extension e
    join pg_namespace n on n.oid = e.extnamespace
    where n.nspname in ('public', 'private')
  $$,
  'DB-SCH-09 no extension is installed in public or private'
);

select * from finish();
rollback;
