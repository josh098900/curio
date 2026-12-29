-- join_activity (T33): its checks in order, the participant row and event it writes, and the token it
-- uses. Uses the seed cast, with the clock pinned to the seed's time, Sunday 10 January 2027, 12:00
-- UTC. Two calls at once are in join_race.test.sql.
begin;
create extension if not exists pgtap with schema extensions;
select plan(45);

select tests.set_clock();

-- Joins as a fixture, as a request to the Data API would: 'joined', or the error's code. A refusal
-- rolls back everything the call wrote.
create function pg_temp.try_join(person text, activity uuid) returns text
  language plpgsql
as $$
declare
  answer text := 'joined';
begin
  perform tests.act_as(person);
  begin
    perform public.join_activity(activity);
  exception when others then
    answer := sqlerrm;
  end;
  perform tests.stop_acting();
  return answer;
end;
$$;

create function pg_temp.going(activity uuid) returns integer
  language sql
  as $$ select joined_count from public.activity_status where activity_id = activity $$;

create function pg_temp.join_events() returns integer
  language sql
  as $$ select count(*)::integer from private.outbox_events where type = 'participant_joined' $$;

-- The tokens left in someone's join bucket; null when no join has used one yet.
create function pg_temp.join_tokens(person text) returns integer
  language sql
  as $$ select tokens from private.rate_limit_buckets where user_id = tests.id(person) and action = 'join' $$;

-- DB-JOIN-02 to DB-JOIN-04, DB-JOIN-17, DB-JOIN-18 and DB-JOIN-23: who can't join anything.

select is(pg_temp.try_join('uma', tests.id('A1')), 'NOT_VERIFIED', 'DB-JOIN-02 uma, never verified, is refused');
select is(pg_temp.try_join('pia', tests.id('A1')), 'NOT_VERIFIED', 'DB-JOIN-02 pia, whose check is running, is refused');
select is(pg_temp.try_join('ref', tests.id('A1')), 'NOT_VERIFIED', 'DB-JOIN-02 ref, refused as under 18, is refused');
select is(
  pg_temp.try_join('rex', tests.id('A1')), 'NOT_VERIFIED',
  'DB-JOIN-02 rex, whose verification was revoked, is refused, though he joined A1 before'
);

update public.profiles set verification_status = 'verified' where id = tests.id('ref');
select is(
  pg_temp.try_join('ref', tests.id('A1')), 'NOT_VERIFIED',
  'DB-JOIN-03 a verified profile not marked over 18 is refused'
);

select is(
  pg_temp.try_join('sam', tests.id('A1')), 'SUSPENDED',
  'DB-JOIN-04 sam, suspended, is refused, though he joined A1 before'
);
update public.profiles set account_status = 'deleted' where id = tests.id('uma');
select is(pg_temp.try_join('uma', tests.id('A1')), 'NOT_ALLOWED', 'DB-JOIN-23 an account being deleted is refused');
delete from public.profiles where id = tests.id('nova');
select is(pg_temp.try_join('nova', tests.id('A1')), 'NOT_ALLOWED', 'DB-JOIN-23 a caller with no profile is refused');

select tests.act_as('anon');
select throws_ok(
  $$ select public.join_activity('00000000-0000-4000-8000-000000000001') $$, '42501', null,
  'DB-JOIN-17 anon can''t call it'
);
select tests.stop_acting();

select is(
  pg_temp.try_join('sam', tests.id('A2')), 'SUSPENDED',
  'DB-JOIN-18 sam gets SUSPENDED for a full activity, since the first failing check wins'
);

select is(pg_temp.going(tests.id('A1')), 3, 'DB-JOIN-02 none of these added anyone to A1');
select is(pg_temp.join_events(), 0, 'DB-JOIN-02 or wrote an event');
select is_empty(
  $$ select user_id from private.rate_limit_buckets where action = 'join' $$, 'DB-JOIN-02 or used a token'
);

-- DB-JOIN-05 to DB-JOIN-07, DB-JOIN-12, DB-JOIN-13 and DB-JOIN-15: activities someone can't join.

select is(pg_temp.try_join('hal', tests.id('A3')), 'CLOSED', 'DB-JOIN-05 A3, which is cancelled, is closed');
select is(pg_temp.try_join('vic', tests.id('A4')), 'CLOSED', 'DB-JOIN-06 A4, which has started, is closed');
select is(pg_temp.try_join('hal', tests.id('A5')), 'CLOSED', 'DB-JOIN-06 A5, which has finished, is closed');
select tests.set_clock('2027-01-11 18:00:00+00');
select is(pg_temp.try_join('vic', tests.id('A1')), 'CLOSED', 'DB-JOIN-06 A1 is closed at exactly its start time');
select tests.set_clock();

select is(pg_temp.try_join('vic', tests.id('A2')), 'FULL', 'DB-JOIN-07 A2, with both places taken, is full');
select is(pg_temp.join_tokens('vic'), null, 'DB-RATE-06 a join refused as FULL uses no token');

select is(pg_temp.try_join('hal', tests.id('A1')), 'NOT_ALLOWED', 'DB-JOIN-12 hal can''t join A1, which he hosts');
update public.activities set host_id = tests.id('adm') where id = tests.id('A6');
select is(
  pg_temp.try_join('sta', tests.id('A6')), 'NOT_ALLOWED',
  'DB-JOIN-12 sta can''t join an event of the hostel she works at, though adm hosts it'
);

select is(
  pg_temp.try_join('bea', tests.id('A1')), 'NOT_FOUND',
  'DB-JOIN-13 bea, whom the host blocked, finds no A1, so the block isn''t revealed'
);
select is(pg_temp.try_join('vic', tests.id('A7')), 'NOT_FOUND', 'DB-JOIN-13 nor does vic find A7, whose host is suspended');
select is(pg_temp.try_join('vic', gen_random_uuid()), 'NOT_FOUND', 'DB-JOIN-15 an activity that doesn''t exist isn''t found');

-- DB-JOIN-14: a block with someone going.

insert into public.blocks (blocker_id, blocked_id) values (tests.id('sta'), tests.id('vic'));
select is(pg_temp.try_join('vic', tests.id('A1')), 'BLOCKED', 'DB-JOIN-14 vic can''t join A1 with sta, who blocked him');
delete from public.blocks where blocker_id = tests.id('sta');
insert into public.blocks (blocker_id, blocked_id) values (tests.id('vic'), tests.id('sta'));
select is(pg_temp.try_join('vic', tests.id('A1')), 'BLOCKED', 'DB-JOIN-14 nor with sta there when he blocked her');
delete from public.blocks where blocker_id = tests.id('vic');

-- DB-JOIN-01 and DB-JOIN-09: vic joins A1, then calls again.

select is(pg_temp.try_join('vic', tests.id('A1')), 'joined', 'DB-JOIN-01 vic joins A1');
select is(pg_temp.going(tests.id('A1')), 4, 'DB-JOIN-01 which adds one to the number going');
select row_eq(
  $$
    select status, joined_at, updated_at from public.activity_participants
    where activity_id = tests.id('A1') and user_id = tests.id('vic')
  $$,
  row('joined'::text, tests.seed_time(), null::timestamptz),
  'DB-JOIN-01 from the moment he joined'
);
select results_eq(
  $$ select payload from private.outbox_events where type = 'participant_joined' $$,
  $$ values (jsonb_build_object('activity_id', tests.id('A1'), 'user_id', tests.id('vic'))) $$,
  'DB-JOIN-01 with an event holding only the two ids'
);
select is(pg_temp.join_tokens('vic'), 9, 'DB-JOIN-01 for one of his ten tokens');

select tests.set_clock('2027-01-10 12:05:00+00');
select is(pg_temp.try_join('vic', tests.id('A1')), 'joined', 'DB-JOIN-09 joining again succeeds');
select results_eq(
  $$
    select joined_at, pg_temp.going(activity_id), pg_temp.join_events(), pg_temp.join_tokens('vic')
    from public.activity_participants where activity_id = tests.id('A1') and user_id = tests.id('vic')
  $$,
  $$ values (tests.seed_time(), 4, 1, 9) $$,
  'DB-JOIN-09 and changes nothing: one row, one event and one token'
);

-- DB-JOIN-10 and DB-JOIN-11: coming back.

update public.activity_participants set status = 'left', updated_at = private.now()
where activity_id = tests.id('A1') and user_id = tests.id('vic');
select tests.set_clock('2027-01-10 12:10:00+00');
select is(pg_temp.try_join('vic', tests.id('A1')), 'joined', 'DB-JOIN-10 vic rejoins A1 after leaving it');
select results_eq(
  $$
    select status, joined_at, updated_at from public.activity_participants
    where activity_id = tests.id('A1') and user_id = tests.id('vic')
  $$,
  $$ values ('joined', '2027-01-10 12:10:00+00'::timestamptz, null::timestamptz) $$,
  'DB-JOIN-10 on the same row, from the moment he came back'
);
select is(pg_temp.join_events(), 2, 'DB-JOIN-10 with an event of its own');

update public.activity_participants set status = 'removed', updated_at = private.now()
where activity_id = tests.id('A1') and user_id = tests.id('vic');
select is(pg_temp.try_join('vic', tests.id('A1')), 'NOT_ALLOWED', 'DB-JOIN-11 vic can''t rejoin A1 once removed');
select is(pg_temp.going(tests.id('A1')), 3, 'DB-JOIN-11 and isn''t going');

-- DB-JOIN-14 again: a block with someone who has left doesn't matter.

update public.activity_participants set status = 'left' where activity_id = tests.id('A1') and user_id = tests.id('sta');
insert into public.blocks (blocker_id, blocked_id) values (tests.id('sta'), tests.id('adm'));
select is(pg_temp.try_join('adm', tests.id('A1')), 'joined', 'DB-JOIN-14 adm joins A1 once sta, who blocked him, has left');
select is(
  pg_temp.try_join('sta', tests.id('A1')), 'BLOCKED', 'DB-JOIN-14 and sta can''t come back while he''s going'
);
delete from public.blocks where blocker_id = tests.id('sta');

-- DB-JOIN-08: the last place. rex, sam and adm are going to A1.

update public.activities set max_participants = 4 where id = tests.id('A1');
select is(pg_temp.try_join('sta', tests.id('A1')), 'joined', 'DB-JOIN-08 sta takes A1''s last place');
delete from public.blocks where blocker_id = tests.id('hal');
select is(pg_temp.try_join('bea', tests.id('A1')), 'FULL', 'DB-JOIN-08 and bea, whom hal no longer blocks, finds it full');

-- DB-JOIN-16: vic's bucket is refilled, then ten joins empty it.

delete from private.rate_limit_buckets;
insert into public.activities (id, host_id, title, category, starts_at, ends_at, timezone, area_label,
                               approx_location, max_participants)
select ('e0000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid, tests.id('hal'), 'Walk ' || n,
  'outdoors', '2027-01-15 18:00:00+00', '2027-01-15 20:00:00+00', 'Europe/Lisbon', 'Alfama',
  'SRID=4326;POINT(-9.13 38.71)', 6
from generate_series(1, 11) as n;
select is(
  (select string_agg(pg_temp.try_join('vic', ('e0000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid),
                     ' ' order by n)
   from generate_series(1, 11) as n),
  repeat('joined ', 10) || 'RATE_LIMITED',
  'DB-JOIN-16 vic''s eleventh join straight after ten is refused'
);
select is(pg_temp.going('e0000000-0000-4000-8000-000000000011'), 0, 'DB-JOIN-16 and adds no one');
select is(pg_temp.join_tokens('vic'), 0, 'DB-JOIN-16 and leaves his tokens at none, not below');

select * from finish();
rollback;
