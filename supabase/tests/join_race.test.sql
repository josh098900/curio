-- Two calls at the same moment (T33). join_activity locks the caller's profile before it checks
-- their account, and the activity before it looks at anything a block, a cancellation or another
-- join could be changing, so the second call waits for the first and then sees what it did. The two
-- connections of tests.connect_racers() commit for real, so the end deletes what they made. The
-- joiners are sta, hal and bea, whose join buckets no other test commits.
begin;
create extension if not exists pgtap with schema extensions;
create extension if not exists dblink with schema extensions;
select plan(9);

select tests.connect_racers();

-- One of vic's activities below, numbered from 1.
create function pg_temp.activity(number integer) returns uuid
  language sql immutable
  as $$ select ('e0000000-0000-4000-8000-0000000000b' || number)::uuid $$;

-- What a person's join runs, for either connection.
create function pg_temp.join_as(person text, number integer) returns text
  language sql
as $$
  select format('do $do$ begin perform tests.act_as(%L); perform public.join_activity(%L); end $do$',
                person, pg_temp.activity(number))
$$;

-- What vic's cut of an activity's places to one runs.
create function pg_temp.cut_to_one(number integer) returns text
  language sql
as $$
  select format(
    'do $do$ begin perform tests.act_as(%L); perform public.update_activity(%L, %L); end $do$',
    'vic', pg_temp.activity(number), '{"max_participants": 1}')
$$;

-- Runs both, the first holding its locks until the second is waiting for them, and says how the second
-- got on, such as 'waited, then FULL'.
create function pg_temp.race(first_call text, second_call text) returns text
  language plpgsql
as $$
declare
  waited boolean;
  answer text := 'done';
begin
  perform extensions.dblink_exec('first', 'begin; do $do$ begin perform tests.set_clock(); end $do$');
  perform extensions.dblink_exec('second', 'begin; do $do$ begin perform tests.set_clock(); end $do$');
  perform extensions.dblink_exec('first', first_call);
  perform extensions.dblink_send_query('second', second_call);
  waited := tests.second_waits_for_first();
  perform extensions.dblink_exec('first', 'commit');
  begin
    perform * from extensions.dblink_get_result('second') as r (result text);
  exception when others then
    answer := sqlerrm;
  end;
  -- An empty result ends the query, so the connection can be used again.
  perform * from extensions.dblink_get_result('second', false) as r (result text);
  perform extensions.dblink_exec('second', 'commit');
  return case when waited then 'waited' else 'did not wait' end || ', then ' || answer;
end;
$$;

-- vic's activities, with hal already going to 3 and 6.
select extensions.dblink_exec('first', format(
  $sql$
    insert into public.activities (id, host_id, title, category, starts_at, ends_at, timezone, area_label,
                                   approx_location, max_participants)
    select ('e0000000-0000-4000-8000-0000000000b' || f.number)::uuid, %L, 'Race ' || f.number, 'food',
      '2027-01-15 18:00:00+00', '2027-01-15 20:00:00+00', 'Europe/Lisbon', 'Baixa',
      'SRID=4326;POINT(-9.1366 38.7105)', f.places
    from (values (1, 6), (2, 6), (3, 2), (4, 6), (5, 1), (6, 2)) as f (number, places);
    insert into public.activity_locations (activity_id, location)
    select id, approx_location from public.activities where title like 'Race _' and host_id = %L;
    insert into public.activity_participants (activity_id, user_id, status)
    select id, %L, 'joined' from public.activities where id in (%L, %L);
  $sql$, tests.id('vic'), tests.id('vic'), tests.id('hal'), pg_temp.activity(3), pg_temp.activity(6)));

select is(
  pg_temp.race(
    format($sql$ update public.profiles set account_status = 'suspended' where id = %L $sql$, tests.id('sta')),
    pg_temp.join_as('sta', 1)),
  'waited, then SUSPENDED',
  'DB-JOIN-04 sta joins as she is being suspended: she waits, then is refused'
);
select is(
  pg_temp.race(
    format(
      $sql$
        update public.profiles set account_status = 'active', verification_status = 'revoked' where id = %L
      $sql$, tests.id('sta')),
    pg_temp.join_as('sta', 1)),
  'waited, then NOT_VERIFIED',
  'DB-JOIN-02 or as her verification is being revoked'
);
select extensions.dblink_exec('first', format(
  $sql$ update public.profiles set verification_status = 'verified' where id = %L $sql$, tests.id('sta')));

select is(
  pg_temp.race(pg_temp.join_as('hal', 1), pg_temp.join_as('bea', 1)), 'waited, then BLOCKED',
  'DB-JOIN-19 bea joins as hal, who has blocked her, does: she waits, then is refused'
);

-- The cancellation's time is a second after the join's, as when the join's call began first.
select is(
  pg_temp.race(
    format(
      $sql$
        do $do$ begin
          perform tests.set_clock(tests.seed_time() + interval '1 second');
          perform tests.act_as('vic');
          perform public.cancel_activity(%L, null);
        end $do$
      $sql$, pg_temp.activity(2)),
    pg_temp.join_as('sta', 2)),
  'waited, then CLOSED',
  'DB-JOIN-20 a join waits for a cancellation, then is refused'
);

select is(
  pg_temp.race(pg_temp.cut_to_one(3), pg_temp.join_as('sta', 3)), 'waited, then FULL',
  'DB-JOIN-21 a join waits for the group size to be cut to the one going, then is refused'
);
select is(
  pg_temp.race(pg_temp.join_as('sta', 6), pg_temp.cut_to_one(6)), 'waited, then INVALID_INPUT',
  'DB-UPD-11 a cut to the one going waits for a join, then is refused'
);

-- As block_user will: the lock on the host's activity first, then the block.
select is(
  pg_temp.race(
    format(
      $sql$
        do $do$ begin
          perform 1 from public.activities where id = %L for update;
          insert into public.blocks (blocker_id, blocked_id) values (%L, %L);
        end $do$
      $sql$, pg_temp.activity(4), tests.id('vic'), tests.id('sta')),
    pg_temp.join_as('sta', 4)),
  'waited, then NOT_FOUND',
  'DB-JOIN-22 a join waits for the host''s block on the joiner, then finds nothing'
);
select extensions.dblink_exec('first', format('delete from public.blocks where blocker_id = %L', tests.id('vic')));

select is(
  pg_temp.race(pg_temp.join_as('sta', 5), pg_temp.join_as('sta', 5)), 'waited, then done',
  'DB-JOIN-09 sta joins twice at once for the last place, and both succeed'
);
select is(
  (select count(*)::integer from private.outbox_events where payload ->> 'activity_id' = pg_temp.activity(5)::text), 1,
  'DB-JOIN-09 with one event'
);

-- What the two connections committed.
select extensions.dblink_exec('first', format(
  $sql$
    delete from private.outbox_events where payload ->> 'activity_id' like 'e0000000-0000-4000-8000-0000000000b_';
    delete from public.activities where title like 'Race _' and host_id = %L;
    delete from private.rate_limit_buckets where action = 'join' and user_id in (%L, %L, %L);
  $sql$, tests.id('vic'), tests.id('sta'), tests.id('hal'), tests.id('bea')));
select extensions.dblink_disconnect('first');
select extensions.dblink_disconnect('second');

select * from finish();
rollback;
