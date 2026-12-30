-- What the activity's page and Your plans show (T34, T35): activity_details() and my_plans(), which run as
-- the caller. Uses the seed cast, with the clock pinned to the seed's time, Sunday 10 January 2027,
-- 12:00 UTC. A1 is hal's; sta, rex (verification revoked after joining) and sam (suspended after
-- joining) are going.
begin;
create extension if not exists pgtap with schema extensions;
select plan(41);

select tests.set_clock();

-- What the current fixture is given of A1's exact meeting point, the host's note and who's going.
create function pg_temp.for_people_going() returns jsonb
  language sql
as $$
  select jsonb_build_object('lat', d.exact_lat, 'lng', d.exact_lng, 'note', d.meeting_note, 'going', d.going)
  from public.activity_details(tests.id('A1')) as d
$$;

-- The seed's activities in the current fixture's plans, in order, such as 'A4 A1 A2'; null for none.
create function pg_temp.plans() returns text
  language sql
as $$
  select string_agg(f.name, ' ' order by p.ordinality)
  from public.my_plans() with ordinality as p
  join unnest(array['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7']) as f (name) on tests.id(f.name) = p.id
$$;

grant execute on all functions in schema pg_temp to authenticated;

-- DB-SUM-06: what everyone who can see an activity gets.

select tests.act_as('uma');
select row_eq(
  $$
    select d.id, d.title, d.description, d.category, d.starts_at, d.ends_at, d.timezone, d.area_label
    from public.activity_details(tests.id('A1')) as d
  $$,
  row(tests.id('A1'), 'Sunset walk in Alfama'::text, 'An easy walk to the viewpoints.'::text,
      'outdoors'::public.activity_category, '2027-01-11 18:00:00+00'::timestamptz,
      '2027-01-11 20:00:00+00'::timestamptz, 'Europe/Lisbon'::text, 'Alfama'::text),
  'DB-SUM-06 uma gets A1''s public columns'
);
select row_eq(
  $$ select d.approx_lat, d.approx_lng from public.activity_details(tests.id('A1')) as d $$,
  (
    select row(extensions.st_y(a.approx_location::extensions.geometry),
               extensions.st_x(a.approx_location::extensions.geometry))
    from public.activities as a where a.id = tests.id('A1')
  ),
  'DB-SUM-06 and its public point'
);
select row_eq(
  $$
    select d.host_id, d.host_name, d.host_avatar_path, d.host_verified, d.hostel_id, d.hostel_name, d.status,
      d.joined_count, d.spaces_left, d.age_bands, d.has_joined
    from public.activity_details(tests.id('A1')) as d
  $$,
  (select s from public.activity_public_summary(tests.id('A1')) as s),
  'DB-SUM-06 and its public summary'
);
select is(
  pg_temp.for_people_going(), '{"lat": null, "lng": null, "note": null, "going": null}',
  'DB-SUM-06 but not the exact meeting point, the note or who''s going'
);
select is(
  (select d.status from public.activity_details(tests.id('A3')) as d), 'cancelled',
  'DB-SUM-06 a cancelled activity can still be opened'
);

-- DB-SUM-06: what only the host and the people going get.

select tests.act_as('sta');
select is(
  pg_temp.for_people_going() - 'going',
  '{"lat": 38.7114, "lng": -9.13, "note": "By the tiled bench at the viewpoint"}',
  'DB-SUM-06 sta, who''s going, gets the exact meeting point and the note'
);
select is(
  pg_temp.for_people_going() -> 'going',
  jsonb_build_array(
    jsonb_build_object('id', tests.id('sta'), 'name', 'Sta', 'avatar_path', null),
    jsonb_build_object('id', tests.id('rex'), 'name', 'Rex', 'avatar_path', null),
    jsonb_build_object('id', tests.id('sam'), 'name', null, 'avatar_path', null)
  ),
  'DB-SUM-06 and who''s going, in the order they joined, with no name for sam, who is suspended'
);
select tests.act_as('hal');
select is(
  pg_temp.for_people_going() - 'going',
  '{"lat": 38.7114, "lng": -9.13, "note": "By the tiled bench at the viewpoint"}',
  'DB-SUM-06 so does hal, the host'
);
select is(
  jsonb_array_length(pg_temp.for_people_going() -> 'going'), 3,
  'DB-SUM-06 with who''s going'
);
select is(
  (select d.going from public.activity_details(tests.id('A3')) as d), null,
  'DB-SUM-06 but not of another host''s activity'
);
select tests.act_as('sta');
select is(
  (select d.going from public.activity_details(tests.id('A6')) as d), '[]',
  'DB-SUM-06 a host whom nobody has joined gets an empty list'
);

select tests.act_as('rex');
select is(
  pg_temp.for_people_going(), '{"lat": null, "lng": null, "note": null, "going": null}',
  'DB-SUM-06 rex, whose verification was revoked after joining, gets none of it'
);
select ok(
  (select d.has_joined from public.activity_details(tests.id('A1')) as d),
  'DB-SUM-06 but is still told he has joined'
);

-- The clean-up deletes the exact point a day after an activity ends.
select tests.stop_acting();
delete from public.activity_locations where activity_id = tests.id('A1');
select tests.act_as('sta');
select row_eq(
  $$ select d.exact_lat, d.meeting_note, jsonb_array_length(d.going) from public.activity_details(tests.id('A1')) as d $$,
  row(null::double precision, null::text, 3),
  'DB-SUM-06 with the exact point deleted, sta still gets who went'
);

-- DB-SUM-06: an activity the caller can't see looks like one that doesn't exist.

select tests.act_as('bea');
select throws_ok(
  $$ select * from public.activity_details(tests.id('A1')) $$, 'PT404', 'NOT_FOUND',
  'DB-SUM-06 bea, whom the host blocked, finds no A1'
);
select tests.act_as('nova');
select throws_ok(
  $$ select * from public.activity_details(tests.id('A1')) $$, 'PT404', 'NOT_FOUND',
  'DB-SUM-06 nor does nova, who hasn''t onboarded'
);
select tests.act_as('uma');
select throws_ok(
  $$ select * from public.activity_details(gen_random_uuid()) $$, 'PT404', 'NOT_FOUND',
  'DB-SUM-06 nor uma one that doesn''t exist'
);
select tests.act_as('anon');
select throws_ok(
  $$ select * from public.activity_details('00000000-0000-4000-8000-000000000001') $$, '42501', null,
  'DB-SUM-06 anon can''t ask'
);

-- DB-SUM-07: what each person hosts or is going to, and nothing else.

select tests.act_as('sta');
select is(pg_temp.plans(), 'A4 A1 A2 A6', 'DB-SUM-07 sta gets what she''s going to and what she hosts, soonest first');
select row_eq(
  $$
    select p.title, p.category, p.starts_at, p.ends_at, p.timezone, p.area_label, p.host_name, p.hostel_name,
      p.status, p.joined_count, p.hosting
    from public.my_plans() as p where p.id = tests.id('A2')
  $$,
  row('Tapas crawl'::text, 'food'::public.activity_category, '2027-01-12 19:00:00+00'::timestamptz,
      '2027-01-12 21:00:00+00'::timestamptz, 'Europe/Lisbon'::text, 'Bairro Alto'::text, 'Hal'::text, null::text,
      'full'::text, 2, false),
  'DB-SUM-07 with what a plan''s card shows'
);
select row_eq(
  $$ select p.hostel_name, p.hosting from public.my_plans() as p where p.id = tests.id('A6') $$,
  row('Gra' || chr(231) || 'a Hostel', true),
  'DB-SUM-07 and her hostel, and that she''s its host'
);
select tests.act_as('hal');
select is(pg_temp.plans(), 'A4 A1 A2', 'DB-SUM-07 hal gets what he hosts');
select tests.act_as('vic');
select results_eq(
  $$ select p.id, p.status from public.my_plans() as p $$,
  $$ values (tests.id('A5'), 'completed'), (tests.id('A3'), 'cancelled') $$,
  'DB-SUM-07 vic gets one that has finished and one he cancelled'
);
select tests.act_as('uma');
select is(pg_temp.plans(), null, 'DB-SUM-07 uma, who has joined and hosts nothing, gets nothing');
select tests.act_as('rex');
select is(pg_temp.plans(), 'A1', 'DB-SUM-07 rex keeps A1, though his verification was revoked');
select tests.act_as('sam');
select is(pg_temp.plans(), null, 'DB-SUM-07 sam, who is suspended, gets nothing');

select tests.stop_acting();
update public.activity_participants set status = 'left'
where activity_id = tests.id('A1') and user_id = tests.id('sta');
select tests.act_as('sta');
select is(pg_temp.plans(), 'A4 A2 A6', 'DB-SUM-07 sta no longer gets A1 once she has left it');

select tests.stop_acting();
update public.profiles set account_status = 'suspended' where id = tests.id('hal');
select tests.act_as('sta');
select is(pg_temp.plans(), 'A6', 'DB-SUM-07 nor the activities of a host who has been suspended');
select tests.act_as('hal');
select is(pg_temp.plans(), null, 'DB-SUM-07 who gets none of them either');

select tests.act_as('anon');
select throws_ok('select * from public.my_plans()', '42501', null, 'DB-SUM-07 anon can''t ask');
select tests.stop_acting();

-- DB-SUM-08: hal moves A1, which sta is going to again since an hour before. vic joins at that moment.

update public.profiles set account_status = 'active' where id = tests.id('hal');
insert into public.activity_locations (activity_id, location) values (tests.id('A1'), 'SRID=4326;POINT(-9.13 38.7114)');
update public.activity_participants set status = 'joined', joined_at = tests.seed_time() - interval '1 hour'
where activity_id = tests.id('A1') and user_id = tests.id('sta');
insert into public.activity_participants (activity_id, user_id, status, joined_at)
values (tests.id('A1'), tests.id('vic'), 'joined', tests.seed_time());

-- Whether the current fixture is told that A1's time changed, on its page and in their plans, and why
-- it was cancelled.
create function pg_temp.news() returns text
  language sql
as $$
  select concat_ws(', ', d.time_changed, (select p.time_changed from public.my_plans() as p where p.id = d.id),
                   d.cancel_reason)
  from public.activity_details(tests.id('A1')) as d
$$;
grant execute on function pg_temp.news() to authenticated;

select tests.act_as('sta');
select is(pg_temp.news(), 'f, f', 'DB-SUM-08 with nothing changed, sta is told nothing');
select tests.act_as('hal');
select public.update_activity(tests.id('A1'), '{"starts_at": "2027-01-11T18:30:00+00:00"}');
select is(pg_temp.news(), 'f, f', 'DB-SUM-08 nor is hal, who changed it');
select tests.act_as('sta');
select is(pg_temp.news(), 't, t', 'DB-SUM-08 sta, who joined before, is told, on the page and in her plans');
select tests.act_as('rex');
select is(pg_temp.news(), 't, t', 'DB-SUM-08 as is rex, whose verification was revoked');
select tests.act_as('vic');
select is(pg_temp.news(), 'f, f', 'DB-SUM-08 vic, who joined once it had moved, isn''t');
select tests.act_as('uma');
select is(pg_temp.news(), 'f', 'DB-SUM-08 nor is uma, who isn''t going');

select tests.act_as('hal');
select public.cancel_activity(tests.id('A1'), 'Heavy rain');
select is(pg_temp.news(), 'f, f, Heavy rain', 'DB-SUM-08 hal cancels it, and sees his reason');
select tests.act_as('rex');
select is(pg_temp.news(), 't, t, Heavy rain', 'DB-SUM-08 so does everyone with a place, rex included');
select tests.act_as('uma');
select is(pg_temp.news(), 'f', 'DB-SUM-08 but not uma');
select tests.act_as('sta');
select is(pg_temp.news(), 't, t, Heavy rain', 'DB-SUM-08 sta sees it');
select tests.stop_acting();
update public.activity_participants set status = 'left' where activity_id = tests.id('A1') and user_id = tests.id('sta');
select tests.act_as('sta');
select is(pg_temp.news(), 'f', 'DB-SUM-08 but not once she has left');
select tests.stop_acting();

select * from finish();
rollback;
