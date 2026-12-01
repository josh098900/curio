-- DB-ONB-03 at the same moment: two onboarding calls for one person. complete_onboarding locks the
-- caller's row before it checks it, so the second waits, then finds the profile complete and gets it
-- back unchanged, rather than writing over the first. A pgTAP test runs in one session, so two more
-- connections race through dblink, as DB-RATE-04 does; they commit for real, so the end puts nova
-- back as the seed has her, not yet onboarded. Its own file, since profiles.test.sql holds locks on
-- nova's row for the rest of its transaction.
begin;
create extension if not exists pgtap with schema extensions;
create extension if not exists dblink with schema extensions;
select plan(3);

create function pg_temp.connection() returns text
  language sql
  as $$
    select format('host=%s port=%s dbname=postgres user=postgres password=postgres',
                  host(inet_server_addr()), inet_server_port())
  $$;

select extensions.dblink_connect('first', pg_temp.connection());
select extensions.dblink_connect('second', pg_temp.connection());
select extensions.dblink_exec('first', 'set statement_timeout = ''10s''');
select extensions.dblink_exec('second', 'set statement_timeout = ''10s''');

create temporary table racers as
select
  (select pid from extensions.dblink('first', 'select pg_backend_pid()') as r (pid integer)) as first_pid,
  (select pid from extensions.dblink('second', 'select pg_backend_pid()') as r (pid integer)) as second_pid;

-- Waits until the second connection is blocked by the first, giving up after about five seconds.
create function pg_temp.second_waits_for_first() returns boolean
  language plpgsql
as $$
begin
  for attempt in 1..500 loop
    if exists (select 1 from racers where pg_blocking_pids(second_pid) @> array[first_pid]) then
      return true;
    end if;
    perform pg_sleep(0.01);
  end loop;
  return false;
end;
$$;

select extensions.dblink_exec('first', 'begin');
select extensions.dblink_exec('first', 'do $do$ begin perform tests.act_as(''nova''); end $do$');
select lives_ok(
  $$ select * from extensions.dblink('first',
       'select (public.complete_onboarding(''First'', true, true, ''2026-12-01'')).display_name')
       as r (name text) $$,
  'DB-ONB-03 the first call onboards nova, holding her profile until it commits'
);

select extensions.dblink_exec('second', 'begin');
select extensions.dblink_exec('second', 'do $do$ begin perform tests.act_as(''nova''); end $do$');
select extensions.dblink_send_query('second',
  'select (public.complete_onboarding(''Second'', true, true, ''2026-12-01'')).display_name');
select ok(pg_temp.second_waits_for_first(), 'DB-ONB-03 a second call at the same moment waits for it');

select extensions.dblink_exec('first', 'commit');
select is(
  (select name from extensions.dblink_get_result('second') as r (name text)),
  'First',
  'DB-ONB-03 then gets the first call''s profile back unchanged'
);
select * from extensions.dblink_get_result('second', false) as r (name text);
select extensions.dblink_exec('second', 'rollback');

-- nova as the seed has her: not yet onboarded.
select extensions.dblink_exec('first', format(
  'update public.profiles set display_name = null, over_18_declared_at = null, terms_version = null,
     terms_accepted_at = null where id = %L', tests.id('nova')));
select extensions.dblink_disconnect('first');
select extensions.dblink_disconnect('second');

select * from finish();
rollback;
