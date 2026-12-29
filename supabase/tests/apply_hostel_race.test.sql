-- DB-HOS-11: two applications by one person at the same moment. Neither call can see the other's row
-- until it commits, so apply_hostel makes one person's calls take turns: the second waits, then finds
-- the first pending. The two connections of tests.connect_racers() commit for real, so the end deletes
-- what they made.
begin;
create extension if not exists pgtap with schema extensions;
create extension if not exists dblink with schema extensions;
select plan(3);

select tests.connect_racers();

create function pg_temp.apply_as_vic(name text) returns text
  language sql
as $$
  select format(
    $sql$
      do $do$ begin
        perform tests.set_clock();
        perform tests.act_as('vic');
        perform public.apply_hostel(jsonb_build_object(
          'name', %L, 'address', 'Rua do Teste 7', 'city', 'Lisbon', 'country', 'PT',
          'location', '{"lat": 38.7114, "lng": -9.13}'::jsonb, 'timezone', 'Europe/Lisbon',
          'contact_email', 'desk@race.curio.test', 'applicant_role', 'Manager'));
      end $do$
    $sql$, name)
$$;

-- How the second call got on, so an error still reaches the clean-up below.
create function pg_temp.second_answer() returns text
  language plpgsql
as $$
begin
  perform * from extensions.dblink_get_result('second') as r (result text);
  return 'applied';
exception when others then
  return sqlerrm;
end;
$$;

select extensions.dblink_exec('first', 'begin');
select extensions.dblink_exec('first', pg_temp.apply_as_vic('First Hostel'));
select extensions.dblink_exec('second', 'begin');
select extensions.dblink_send_query('second', pg_temp.apply_as_vic('Second Hostel'));
select ok(tests.second_waits_for_first(), 'DB-HOS-11 vic applies twice at once: the second waits for the first');

select extensions.dblink_exec('first', 'commit');
select is(pg_temp.second_answer(), 'NOT_ALLOWED', 'DB-HOS-11 then is refused');
select * from extensions.dblink_get_result('second', false) as r (result text);
select extensions.dblink_exec('second', 'commit');
select results_eq(
  $$ select name from public.hostels where applied_by = tests.id('vic') $$, array['First Hostel'],
  'DB-HOS-11 leaving the one application'
);

-- What the two connections committed.
select extensions.dblink_exec('first', format(
  $sql$
    delete from private.outbox_events
    where payload ->> 'hostel_id' in (select id::text from public.hostels where applied_by = %1$L);
    delete from public.hostels where applied_by = %1$L;
  $sql$, tests.id('vic')));
select extensions.dblink_disconnect('first');
select extensions.dblink_disconnect('second');

select * from finish();
rollback;
