-- The hourly retention clean-up (T37): each limit in the retention table, a second before it and a
-- second after. Uses the seed cast; the seed's time is Sunday 10 January 2027, 12:00 UTC.
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

-- Runs the clean-up a second before the limit and a second after it, and says what became of the
-- row the query finds.
create function pg_temp.around(limit_at timestamptz, find text) returns text
  language plpgsql
as $$
declare
  kept_before boolean;
  kept_after boolean;
begin
  perform tests.set_clock(limit_at - interval '1 second');
  perform private.delete_expired_data();
  execute format('select exists (%s)', find) into kept_before;
  perform tests.set_clock(limit_at + interval '1 second');
  perform private.delete_expired_data();
  execute format('select exists (%s)', find) into kept_after;
  return case when kept_before then 'kept' else 'deleted' end
    || ', then ' || case when kept_after then 'kept' else 'deleted' end;
end;
$$;

-- Each asked for a first code two days before the seed's time and another at it. The second is
-- confirmed and the third has signed in. Supabase Auth records both at once, but either alone must
-- keep an account.
insert into auth.users (id, email, created_at, confirmation_sent_at, email_confirmed_at, last_sign_in_at) values
  ('10000000-0000-4000-8000-000000000001', 'unconfirmed@example.com', tests.seed_time() - interval '2 days',
   tests.seed_time(), null, null),
  ('10000000-0000-4000-8000-000000000002', 'confirmed@example.com', tests.seed_time() - interval '2 days',
   tests.seed_time(), tests.seed_time(), null),
  ('10000000-0000-4000-8000-000000000003', 'unlinked@example.com', tests.seed_time() - interval '2 days',
   tests.seed_time(), null, tests.seed_time());

select is(
  pg_temp.around(tests.seed_time() + interval '24 hours',
    $$ select 1 from auth.users where id = '10000000-0000-4000-8000-000000000001' $$),
  'kept, then deleted',
  'DB-JOB-12 a sign-up never confirmed goes 24 hours after its last code, however old it is'
);
select is_empty(
  $$ select 1 from public.profiles where id = '10000000-0000-4000-8000-000000000001' $$,
  'DB-JOB-12 its profile goes with it'
);
select isnt_empty(
  $$
    select 1 from auth.users as u join public.profiles as p on p.id = u.id
    where u.id = '10000000-0000-4000-8000-000000000002'
  $$,
  'DB-JOB-12 a confirmed one of the same age stays, with its profile'
);
select isnt_empty(
  $$ select 1 from auth.users where id = '10000000-0000-4000-8000-000000000003' $$,
  'DB-JOB-12 nobody who has ever signed in goes, confirmed or not'
);

insert into auth.audit_log_entries (id, payload, created_at)
values ('20000000-0000-4000-8000-000000000001', '{}', tests.seed_time());
select is(
  pg_temp.around(tests.seed_time() + interval '24 hours',
    $$ select 1 from auth.audit_log_entries where id = '20000000-0000-4000-8000-000000000001' $$),
  'kept, then deleted',
  'DB-JOB-12 an entry in Supabase Auth''s own log goes after 24 hours'
);

-- A1 ends on 11 January at 20:00 UTC. A3 is cancelled, and would have ended on the 13th at 17:00.
select is(
  pg_temp.around('2027-01-12 20:00:00+00', format('select 1 from public.activity_locations where activity_id = %L', tests.id('A1'))),
  'kept, then deleted',
  'DB-JOB-08 an exact location goes 24 hours after the activity''s end'
);
select is(
  pg_temp.around('2027-01-14 17:00:00+00', format('select 1 from public.activity_locations where activity_id = %L', tests.id('A3'))),
  'kept, then deleted',
  'DB-JOB-08 a cancelled activity''s goes 24 hours after it would have ended'
);

-- A stay ends by the hostel's own date. Sao Paulo is three hours behind UTC, so 15 January is over
-- there at 03:00 UTC on the 16th.
update public.hostels set timezone = 'America/Sao_Paulo' where id = tests.id('H1');
insert into public.stays (user_id, hostel_id, check_in, check_out)
values (tests.id('vic'), tests.id('H1'), '2027-01-12', '2027-01-15');

select is(
  pg_temp.around('2027-01-16 03:00:00+00', format('select 1 from public.stays where user_id = %L', tests.id('vic'))),
  'kept, then deleted',
  'DB-JOB-09 a stay goes once its check-out date has passed where the hostel is'
);

insert into private.outbox_events (type, payload, status, available_at, created_at)
select 'participant_joined', '{"test": "retention"}', status, tests.seed_time(), tests.seed_time() - interval '1 day'
from unnest(array['pending', 'processing', 'sent', 'failed']) as status;

select is(
  pg_temp.around(tests.seed_time() + interval '7 days',
    $$ select 1 from private.outbox_events where payload = '{"test": "retention"}' and status = 'sent' $$),
  'kept, then deleted',
  'DB-JOB-09 a sent outbox event goes 7 days after it was due'
);

insert into public.messages (activity_id, sender_id, body, created_at)
select tests.id(activity), tests.id('hal'), 'See you there', tests.seed_time()
from unnest(array['A1', 'A3']) as activity;

select is(
  pg_temp.around('2027-02-10 20:00:00+00', format('select 1 from public.messages where activity_id = %L', tests.id('A1'))),
  'kept, then deleted',
  'DB-JOB-09 a message goes 30 days after its activity''s end, not after it was sent'
);
select is(
  pg_temp.around('2027-02-12 17:00:00+00', format('select 1 from public.messages where activity_id = %L', tests.id('A3'))),
  'kept, then deleted',
  'DB-JOB-09 a message in a cancelled activity goes 30 days after it would have ended'
);

insert into private.webhook_events (id, type, status, received_at)
select 'evt_retention_' || status, 'identity.verification_session.verified', status, '2027-02-01 12:00:00+00'
from unnest(array['received', 'processed', 'failed']) as status;

select is(
  pg_temp.around('2027-03-03 12:00:00+00', $$ select 1 from private.webhook_events where id = 'evt_retention_processed' $$),
  'kept, then deleted',
  'DB-JOB-09 a webhook event goes 30 days after it arrived'
);
select is_empty(
  $$ select 1 from private.webhook_events where id like 'evt_retention_%' $$,
  'DB-JOB-09 whatever became of it'
);

insert into public.notifications (user_id, type, payload, dedupe_key, read_at, created_at) values
  (tests.id('vic'), 'activity_changed', '{}', 'retention-read', '2027-01-11 12:00:00+00', '2027-01-10 12:00:00+00'),
  (tests.id('vic'), 'activity_changed', '{}', 'retention-unread', null, '2027-01-10 12:00:00+00');

select is(
  pg_temp.around('2027-04-10 12:00:00+00', $$ select 1 from public.notifications where dedupe_key = 'retention-read' $$),
  'kept, then deleted',
  'DB-JOB-09 a notification goes after 90 days'
);
select is_empty(
  $$ select 1 from public.notifications where dedupe_key = 'retention-unread' $$,
  'DB-JOB-09 read or not'
);

-- Three months on, what the outbox still owes is untouched.
select set_eq(
  $$ select status from private.outbox_events where payload = '{"test": "retention"}' $$,
  array['pending', 'processing', 'failed'],
  'DB-JOB-09 an outbox event that failed, or isn''t sent yet, stays'
);

-- The seed pauses the job on local and CI databases, so this doesn't check that it's active.
select results_eq(
  $$ select schedule, command, username from cron.job where jobname = 'delete-expired-data' $$,
  $$ values ('0 * * * *'::text, 'select private.delete_expired_data()'::text, 'postgres'::text) $$,
  'DB-JOB-13 the clean-up runs every hour, as the database owner'
);
select ok(
  not has_function_privilege(client, 'private.delete_expired_data()', 'execute'),
  'DB-JOB-13 ' || client || ' can''t call it'
)
from unnest(array['anon', 'authenticated', 'service_role']) as client;

select * from finish();
rollback;
