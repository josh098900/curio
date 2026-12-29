-- Who can read an activity, and what its public summary says (T28). Uses the seed cast, with the
-- clock pinned to the seed's time, Sunday 10 January 2027, 12:00 UTC.
begin;
create extension if not exists pgtap with schema extensions;
select plan(23);

select tests.set_clock();

-- The seed's activities the current fixture reads directly, such as 'A1 A2'; null for none.
create function pg_temp.readable() returns text
  language sql
as $$
  select string_agg(f.name, ' ' order by f.name)
  from unnest(array['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7']) as f (name)
  join public.activities as a on a.id = tests.id(f.name);
$$;

grant execute on all functions in schema pg_temp to authenticated;

-- DB-RLS-08: a block hides its people's activities from each other, whichever of them made it.

select tests.act_as('bea');
select is(pg_temp.readable(), 'A3 A5 A6', 'DB-RLS-08 bea reads none of the activities of hal, who blocked her');
select tests.stop_acting();
insert into public.blocks (blocker_id, blocked_id) values (tests.id('uma'), tests.id('sta'));
select tests.act_as('uma');
select is(pg_temp.readable(), 'A1 A2 A3 A4 A5', 'DB-RLS-08 uma doesn''t read the activity of sta, whom she blocked');
select tests.stop_acting();

-- DB-RLS-09: a suspended or deleted host's activities are hidden.

select tests.act_as('vic');
select is(pg_temp.readable(), 'A1 A2 A3 A4 A5 A6', 'DB-RLS-09 vic doesn''t read A7, whose host is suspended');
select tests.stop_acting();
update public.profiles set account_status = 'deleted' where id = tests.id('hal');
select tests.act_as('vic');
select is(pg_temp.readable(), 'A3 A5 A6', 'DB-RLS-09 vic doesn''t read the activities of a host who deleted their account');
select tests.stop_acting();
update public.profiles set account_status = 'active' where id = tests.id('hal');

-- DB-RLS-39: only someone active who has onboarded reads activities.

select tests.act_as('nova');
select is(pg_temp.readable(), null, 'DB-RLS-39 nova, who hasn''t onboarded, reads no activity');
select tests.act_as('sam');
select is(pg_temp.readable(), null, 'DB-RLS-39 sam, who is suspended, reads no activity, not even his own');

-- DB-RLS-40: a cancelled activity's reason isn't for everyone who can read the activity.

select tests.act_as('uma');
select throws_ok(
  'select cancel_reason from public.activities', '42501', null,
  'DB-RLS-40 uma can''t read why an activity was cancelled'
);
select is(
  (select cancelled_at from public.activities where id = tests.id('A3')), '2027-01-09 12:00:00+00',
  'DB-RLS-40 she can read that it was'
);

-- DB-SUM-01: the host and badge, the counts, the age bands and the status, with no names.

select tests.act_as('vic');
select row_eq(
  $$ select * from public.activity_public_summary(tests.id('A1')) $$,
  row(tests.id('hal'), 'Hal'::text, null::text, true, null::uuid, null::text, 'scheduled'::text, 3, 3,
      '{"25-34": 2, "35-44": 1}'::jsonb, false),
  'DB-SUM-01 A1 has three people going, in two age bands, and three spaces left'
);
select row_eq(
  $$ select * from public.activity_public_summary(tests.id('A6')) $$,
  row(tests.id('sta'), 'Sta'::text, null::text, true, tests.id('H1'),
      ('Gra' || chr(231) || 'a Hostel')::text, 'scheduled'::text, 0, 10, '{}'::jsonb, false),
  'DB-SUM-01 A6 is its hostel''s, with nobody going yet'
);
select results_eq(
  $$
    select f.name, s.status, s.spaces_left
    from (values ('A2'), ('A3'), ('A4'), ('A5')) as f (name)
    cross join lateral public.activity_public_summary(tests.id(f.name)) as s
    order by f.name
  $$,
  $$ values ('A2', 'full', 0), ('A3', 'cancelled', 8), ('A4', 'in_progress', 3), ('A5', 'completed', 4) $$,
  'DB-SUM-01 each has its status, with no spaces left once it''s full'
);

select tests.act_as('sta');
select ok(
  (select s.has_joined from public.activity_public_summary(tests.id('A1')) as s),
  'DB-SUM-01 sta is told she has joined A1'
);

-- DB-SUM-05: someone whose verification was revoked after joining keeps their place.

select tests.act_as('rex');
select row_eq(
  $$ select s.has_joined, s.joined_count from public.activity_public_summary(tests.id('A1')) as s $$,
  row(true, 3),
  'DB-SUM-05 rex, whose verification was revoked after joining A1, is still told he has joined, and still counted'
);

-- DB-SUM-01: neither badge outlasts what it stands for.

select tests.stop_acting();
update public.profiles set verification_status = 'revoked' where id = tests.id('sta');
update public.hostels set status = 'rejected' where id = tests.id('H1');
select tests.act_as('vic');
select row_eq(
  $$ select s.host_verified, s.hostel_name from public.activity_public_summary(tests.id('A6')) as s $$,
  row(false, null::text),
  'DB-SUM-01 a host whose verification was revoked has no badge, and nor has a hostel that isn''t approved'
);

-- DB-SUM-02: people who left or were removed aren't counted.

select tests.stop_acting();
update public.activity_participants set status = 'left'
where activity_id = tests.id('A1') and user_id = tests.id('sta');
update public.activity_participants set status = 'removed'
where activity_id = tests.id('A1') and user_id = tests.id('rex');
select tests.act_as('sta');
select row_eq(
  $$
    select s.joined_count, s.spaces_left, s.age_bands, s.has_joined
    from public.activity_public_summary(tests.id('A1')) as s
  $$,
  row(1, 5, '{"35-44": 1}'::jsonb, false),
  'DB-SUM-02 with sta gone and rex removed, one person is going, and sta is no longer told she has joined'
);

-- DB-SUM-02: someone refused after joining, as under 18, has no age band but is still going.

select tests.stop_acting();
update public.profiles set age_band = null where id = tests.id('sam');
select tests.act_as('vic');
select row_eq(
  $$ select s.joined_count, s.age_bands from public.activity_public_summary(tests.id('A1')) as s $$,
  row(1, '{}'::jsonb),
  'DB-SUM-02 someone with no age band is counted, in no band'
);

-- DB-SUM-03: an activity the caller can't see looks like one that doesn't exist.

select tests.act_as('bea');
select throws_ok(
  $$ select * from public.activity_public_summary(tests.id('A1')) $$, 'PT404', 'NOT_FOUND',
  'DB-SUM-03 bea, whom the host blocked, finds no A1'
);
select tests.act_as('vic');
select throws_ok(
  $$ select * from public.activity_public_summary(tests.id('A7')) $$, 'PT404', 'NOT_FOUND',
  'DB-SUM-03 vic finds no A7, whose host is suspended'
);
select throws_ok(
  $$ select * from public.activity_public_summary(gen_random_uuid()) $$, 'PT404', 'NOT_FOUND',
  'DB-SUM-03 nor an activity that doesn''t exist'
);
-- DB-SUM-04: only someone active who has onboarded gets a summary.

select tests.act_as('nova');
select throws_ok(
  $$ select * from public.activity_public_summary(tests.id('A1')) $$, 'PT404', 'NOT_FOUND',
  'DB-SUM-04 nova, who hasn''t onboarded, gets no summary'
);
select tests.act_as('sam');
select throws_ok(
  $$ select * from public.activity_public_summary(tests.id('A1')) $$, 'PT404', 'NOT_FOUND',
  'DB-SUM-04 sam, who is suspended, gets none, though he had joined'
);
select throws_ok(
  $$ select * from public.activity_public_summary(tests.id('A7')) $$, 'PT404', 'NOT_FOUND',
  'DB-SUM-04 nor one of the activity he hosts'
);
select tests.act_as('anon');
select throws_ok(
  $$ select * from public.activity_public_summary('00000000-0000-4000-8000-000000000001') $$, '42501', null,
  'DB-SUM-04 anon can''t ask for one'
);
select tests.stop_acting();

select * from finish();
rollback;
