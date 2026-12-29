-- cancel_activity (T35). Uses the seed cast, with the clock pinned to the seed's time, Sunday 10
-- January 2027, 12:00 UTC. sta, rex (verification revoked) and sam (suspended) are going to A1,
-- which hal hosts.
begin;
create extension if not exists pgtap with schema extensions;
select plan(31);

select tests.set_clock();

-- Cancels as a fixture, as a request to the Data API would: 'done', or the error's code with any
-- field details.
create function pg_temp.try_cancel(person text, activity uuid, reason text default null) returns text
  language plpgsql
as $$
declare
  answer text := 'done';
  error_detail text;
begin
  perform tests.act_as(person);
  begin
    perform public.cancel_activity(activity, reason);
  exception when others then
    get stacked diagnostics error_detail = pg_exception_detail;
    answer := sqlerrm || coalesce(' ' || nullif(error_detail, ''), '');
  end;
  perform tests.stop_acting();
  return answer;
end;
$$;

-- When an activity was cancelled, and why.
create function pg_temp.cancellation(activity text) returns text
  language sql
as $$
  select concat_ws(': ', a.cancelled_at at time zone 'UTC', a.cancel_reason)
  from public.activities as a where a.id = tests.id(activity)
$$;

-- Reminders waiting for A1 and A2, and one already sent for A1.
insert into private.outbox_events (type, payload, status)
select 'reminder_due', jsonb_build_object('activity_id', tests.id(f.activity), 'user_id', tests.id('sta')), f.status
from (values ('A1', 'pending'), ('A2', 'pending'), ('A1', 'sent')) as f (activity, status);

-- DB-CAN-03, DB-CAN-04 and DB-CAN-07: who can't, and when.

select is(pg_temp.try_cancel('vic', tests.id('A5')), 'CLOSED', 'DB-CAN-03 vic can''t cancel A5, which has finished');
select tests.set_clock('2027-01-11 20:00:00+00');
select is(pg_temp.try_cancel('hal', tests.id('A1')), 'CLOSED', 'DB-CAN-03 nor hal A1 at exactly its end time');
select tests.set_clock();
select is(pg_temp.try_cancel('vic', tests.id('A1')), 'NOT_ALLOWED', 'DB-CAN-04 vic can''t cancel A1');
select is(pg_temp.try_cancel('sta', tests.id('A1')), 'NOT_ALLOWED', 'DB-CAN-04 nor can sta, who''s going');
select is(pg_temp.try_cancel('bea', tests.id('A1')), 'NOT_FOUND', 'DB-CAN-07 bea, whom hal blocked, finds no A1');
select is(pg_temp.try_cancel('nova', tests.id('A1')), 'NOT_FOUND', 'DB-CAN-07 nor does nova, who hasn''t onboarded');
select is(pg_temp.try_cancel('sam', tests.id('A7')), 'NOT_FOUND', 'DB-CAN-07 nor sam, suspended, the activity he hosts');
select is(pg_temp.try_cancel('hal', gen_random_uuid()), 'NOT_FOUND', 'DB-CAN-07 nor hal one that doesn''t exist');
select tests.act_as('anon');
select throws_ok(
  $$ select public.cancel_activity('a0000000-0000-4000-8000-000000000001', null) $$, '42501', null,
  'DB-CAN-07 anon can''t call it'
);
select tests.stop_acting();

-- DB-CAN-06: the reason.

select is(
  pg_temp.try_cancel('hal', tests.id('A1'), repeat('r', 301)), 'INVALID_INPUT {"reason": "too_long"}',
  'DB-CAN-06 a reason of 301 characters is refused'
);
select is(pg_temp.cancellation('A1'), '', 'DB-CAN-06 and cancels nothing');
select is(
  (select count(*)::integer from private.outbox_events), 3,
  'DB-CAN-06 none of these refusals wrote or dropped an event'
);
select is(pg_temp.try_cancel('hal', tests.id('A2'), repeat('r', 300)), 'done', 'DB-CAN-06 one of 300 is accepted');
select is(pg_temp.cancellation('A2'), '2027-01-10 12:00:00: ' || repeat('r', 300), 'DB-CAN-06 and stored');
select results_eq(
  $$
    select payload ->> 'activity_id', status from private.outbox_events
    where type = 'reminder_due' order by status
  $$,
  $$ values (tests.id('A1')::text, 'pending'), (tests.id('A1')::text, 'sent') $$,
  'DB-CAN-01 cancelling A2 drops its own reminder, and leaves A1''s'
);

-- Calls that several checks would refuse.
select is(
  pg_temp.try_cancel('vic', tests.id('A2')), 'NOT_ALLOWED',
  'DB-CAN-04 vic hears that A2 isn''t his, though it''s already cancelled'
);
select is(
  pg_temp.try_cancel('hal', tests.id('A2'), repeat('r', 301)), 'done',
  'DB-CAN-02 one already cancelled succeeds, whatever the reason'
);
select is(
  pg_temp.try_cancel('vic', tests.id('A5'), repeat('r', 301)), 'CLOSED',
  'DB-CAN-03 that A5 has finished comes before what''s wrong with the reason'
);

-- DB-CAN-01: hal cancels A1.

select is(pg_temp.try_cancel('hal', tests.id('A1'), '  Heavy rain all evening ' || chr(10)), 'done', 'DB-CAN-01 hal cancels A1');
select is(
  pg_temp.cancellation('A1'), '2027-01-10 12:00:00: Heavy rain all evening',
  'DB-CAN-01 it''s cancelled now, with the reason trimmed'
);
select results_eq(
  $$
    select payload from private.outbox_events
    where type = 'activity_cancelled' and payload ->> 'activity_id' = tests.id('A1')::text order by payload
  $$,
  $$
    select jsonb_build_object('activity_id', tests.id('A1'), 'user_id', tests.id(f.name)) as payload
    from unnest(array['rex', 'sta']) as f (name) order by payload
  $$,
  'DB-CAN-01 one event, with ids only, for each person going but sam, who is suspended'
);
select results_eq(
  $$ select payload ->> 'activity_id', status from private.outbox_events where type = 'reminder_due' $$,
  $$ values (tests.id('A1')::text, 'sent') $$,
  'DB-CAN-01 the reminder still waiting is dropped, and the one sent stays'
);

-- DB-CAN-02: again, an hour later.

select tests.set_clock('2027-01-10 13:00:00+00');
select is(pg_temp.try_cancel('hal', tests.id('A1'), 'Another reason'), 'done', 'DB-CAN-02 cancelling A1 again succeeds');
select is(
  pg_temp.cancellation('A1'), '2027-01-10 12:00:00: Heavy rain all evening', 'DB-CAN-02 and changes nothing'
);
select is(
  (
    select count(*)::integer from private.outbox_events
    where type = 'activity_cancelled' and payload ->> 'activity_id' = tests.id('A1')::text
  ), 2,
  'DB-CAN-02 with no more events'
);
select tests.set_clock('2027-01-12 12:00:00+00');
select is(pg_temp.try_cancel('hal', tests.id('A1')), 'done', 'DB-CAN-02 even once it would have finished');
select tests.set_clock();

-- DB-CAN-05: hal cancels A4, which has started, with a blank reason.

select is(pg_temp.try_cancel('hal', tests.id('A4'), '   '), 'done', 'DB-CAN-05 hal cancels A4, which is under way');
select is(pg_temp.cancellation('A4'), '2027-01-10 12:00:00', 'DB-CAN-06 a blank reason is stored as none');
select is(
  (select status from public.activity_status where activity_id = tests.id('A4')), 'cancelled',
  'DB-CAN-05 and it''s cancelled'
);

-- DB-CAN-07: a hostel's staff, for an event someone else hosts.

update public.activities set host_id = tests.id('vic') where id = tests.id('A6');
select is(pg_temp.try_cancel('hal', tests.id('A6')), 'NOT_ALLOWED', 'DB-CAN-07 hal, who isn''t staff, can''t cancel H1''s event');
select is(pg_temp.try_cancel('sta', tests.id('A6')), 'done', 'DB-CAN-07 sta can');

select * from finish();
rollback;
