-- leave_activity (T33). Uses the seed cast, with the clock pinned to the seed's time, Sunday 10
-- January 2027, 12:00 UTC. sta, rex (verification revoked) and sam (suspended) are going to A1.
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

select tests.set_clock();

-- Leaves as a fixture, as a request to the Data API would: 'done', or the error's code.
create function pg_temp.try_leave(person text, activity uuid) returns text
  language plpgsql
as $$
declare
  answer text := 'done';
begin
  perform tests.act_as(person);
  begin
    perform public.leave_activity(activity);
  exception when others then
    answer := sqlerrm;
  end;
  perform tests.stop_acting();
  return answer;
end;
$$;

-- Every participant row and event, to show that a call changed nothing.
create function pg_temp.everything() returns text
  language sql
as $$
  select (select string_agg(p::text, ' ' order by p.activity_id, p.user_id) from public.activity_participants as p)
    || (select count(*) from private.outbox_events)
$$;
create temporary table at_start as select pg_temp.everything() as state;

-- DB-LEAVE-02 to DB-LEAVE-04: nothing changes.

select is(pg_temp.try_leave('sta', tests.id('A4')), 'CLOSED', 'DB-LEAVE-02 sta can''t leave A4, which has started');
select tests.set_clock('2027-01-11 18:00:00+00');
select is(pg_temp.try_leave('sta', tests.id('A1')), 'CLOSED', 'DB-LEAVE-02 nor A1 at exactly its start time');
select tests.set_clock();

select is(pg_temp.try_leave('vic', tests.id('A1')), 'done', 'DB-LEAVE-03 vic leaves A1, which he never joined, without an error');
select is(pg_temp.try_leave('vic', tests.id('A4')), 'done', 'DB-LEAVE-03 and A4, though it has started');
select is(pg_temp.try_leave('bea', tests.id('A1')), 'done', 'DB-LEAVE-03 as does bea A1, which she can''t see');
select is(pg_temp.try_leave('bea', gen_random_uuid()), 'done', 'DB-LEAVE-03 and one that doesn''t exist, so she learns nothing');

select is(pg_temp.try_leave('hal', tests.id('A1')), 'NOT_ALLOWED', 'DB-LEAVE-04 hal can''t leave A1, which he hosts');

select is(pg_temp.everything(), (select state from at_start), 'DB-LEAVE-03 none of these changed a row or wrote an event');

-- DB-LEAVE-01: sta leaves A1.

select is(pg_temp.try_leave('sta', tests.id('A1')), 'done', 'DB-LEAVE-01 sta leaves A1');
select row_eq(
  $$
    select status, joined_at, updated_at from public.activity_participants
    where activity_id = tests.id('A1') and user_id = tests.id('sta')
  $$,
  row('left'::text, tests.seed_time() - interval '13 days', tests.seed_time()),
  'DB-LEAVE-01 her row says when'
);
select is(
  (select joined_count from public.activity_status where activity_id = tests.id('A1')), 2,
  'DB-LEAVE-01 her place is free'
);
select results_eq(
  'select type, payload from private.outbox_events',
  $$ values ('participant_left', jsonb_build_object('activity_id', tests.id('A1'), 'user_id', tests.id('sta'))) $$,
  'DB-LEAVE-01 and an event for the host holds only the two ids'
);

select tests.set_clock('2027-01-10 12:05:00+00');
select is(pg_temp.try_leave('sta', tests.id('A1')), 'done', 'DB-LEAVE-03 leaving again succeeds');
select results_eq(
  $$
    select updated_at, (select count(*)::integer from private.outbox_events) from public.activity_participants
    where activity_id = tests.id('A1') and user_id = tests.id('sta')
  $$,
  $$ values (tests.seed_time(), 1) $$,
  'DB-LEAVE-03 and changes nothing: the same time, and one event'
);

-- DB-LEAVE-05: leaving needs no ID check, nor an active account.

select is(pg_temp.try_leave('rex', tests.id('A1')), 'done', 'DB-LEAVE-05 rex, whose verification was revoked, leaves A1');
select is(pg_temp.try_leave('sam', tests.id('A1')), 'done', 'DB-LEAVE-05 so does sam, who is suspended');
select is(
  (select joined_count from public.activity_status where activity_id = tests.id('A1')), 0,
  'DB-LEAVE-05 which frees both places'
);
select is(
  (select count(*)::integer from private.outbox_events where type = 'participant_left'), 3,
  'DB-LEAVE-05 with an event for each'
);

-- DB-LEAVE-03: someone removed stays removed, or they could rejoin.

update public.activity_participants set status = 'removed' where activity_id = tests.id('A1') and user_id = tests.id('rex');
select is(pg_temp.try_leave('rex', tests.id('A1')), 'done', 'DB-LEAVE-03 rex, removed, leaves without an error');
select is(
  (select status from public.activity_participants where activity_id = tests.id('A1') and user_id = tests.id('rex')),
  'removed', 'DB-LEAVE-03 and is still removed'
);

select * from finish();
rollback;
