-- create_activity (T25): the checks in order (a retry, the rate limit, suspension, verified and
-- over 18, valid fields, then hostel events only from staff of an approved hostel), the activity,
-- its exact meeting point and its grid-snapped public point written together, no direct writes to
-- activities or activity_locations, and the host's reads of both. Uses the seed cast, with the clock pinned to the
-- seed's time, Sunday 10 January 2027, 12:00 UTC.
begin;
create extension if not exists pgtap with schema extensions;
select plan(113);

select tests.set_clock();

-- Valid details, starting five days after the seed's time, with keys changed or left out.
create function pg_temp.details(changes jsonb default '{}', without text default '') returns jsonb
  language sql
as $$
  select (jsonb_build_object(
    'title', 'Sunset walk to the castle', 'description', 'An easy walk to the viewpoints.',
    'category', 'outdoors', 'timezone', 'Europe/Lisbon',
    'starts_at', '2027-01-15T18:00:00Z', 'ends_at', '2027-01-15T20:00:00Z',
    'area_label', 'Alfama', 'max_participants', 6
  ) - without) || changes;
$$;

-- Calls create_activity as the current fixture, as a request to the Data API would: 'created', or
-- the error's code with any field details, such as 'INVALID_INPUT {"title": "too_short"}'. A
-- refusal rolls back everything the call wrote.
create function pg_temp.try_create(
  details jsonb default pg_temp.details(),
  meeting_point jsonb default '{"lat": 38.7114, "lng": -9.13}',
  meeting_note text default 'By the fountain',
  hostel_id uuid default null,
  id uuid default gen_random_uuid()
) returns text
  language plpgsql
as $$
declare
  error_message text;
  error_detail text;
begin
  perform public.create_activity(try_create.id, try_create.details, try_create.meeting_point,
                                 try_create.meeting_note, try_create.hostel_id);
  return 'created';
exception when others then
  get stacked diagnostics error_message = message_text, error_detail = pg_exception_detail;
  return error_message || coalesce(' ' || nullif(error_detail, ''), '');
end;
$$;

create function pg_temp.create_tokens(person text) returns integer
  language sql
  as $$ select tokens from private.rate_limit_buckets where user_id = tests.id(person) and action = 'create' $$;

-- A geography point's longitude and latitude, compared exactly.
create function pg_temp.lng_lat(point extensions.geography) returns float8[]
  language sql
  as $$ select array[extensions.st_x(point::extensions.geometry), extensions.st_y(point::extensions.geometry)] $$;

grant execute on all functions in schema pg_temp to authenticated;

-- DB-CRE-01: vic creates an activity. The title holds a decomposed é, so it's stored in NFC form.

select tests.act_as('vic');
select row_eq(
  $$
    select host_id, hostel_id, title, description, category::text, starts_at, ends_at, timezone,
      area_label, max_participants, cancelled_at
    from public.create_activity(
      'e0000000-0000-4000-8000-000000000001',
      pg_temp.details(jsonb_build_object(
        'title', '  Cafe' || U&'\0301' || ' crawl in Alfama  ', 'description', '   ',
        'starts_at', '2027-01-15T18:00:00+00:00', 'ends_at', '2027-01-15T20:00:00+00:00')),
      '{"lat": 38.7114, "lng": -9.13}', '  By the tiled bench  ', null)
  $$,
  row(tests.id('vic'), null::uuid, 'Caf' || U&'\00e9' || ' crawl in Alfama', null::text, 'outdoors'::text,
      '2027-01-15 18:00:00+00'::timestamptz, '2027-01-15 20:00:00+00'::timestamptz, 'Europe/Lisbon'::text,
      'Alfama'::text, 6, null::timestamptz),
  'DB-CRE-01 vic creates an activity, returned as stored: text trimmed and in NFC form, times as instants in UTC'
);
select tests.stop_acting();

select is(
  (select pg_temp.lng_lat(location) || array[char_length(meeting_note)::float8]
   from public.activity_locations where activity_id = 'e0000000-0000-4000-8000-000000000001'),
  array[-9.13, 38.7114, char_length('By the tiled bench')]::float8[],
  'DB-CRE-01 its exact meeting point is saved with it, the note trimmed'
);
select is(
  (select pg_temp.lng_lat(approx_location) from public.activities where id = 'e0000000-0000-4000-8000-000000000001'),
  array[-9.125280358859328, 38.715]::float8[],
  'DB-CRE-01 and its public point, the middle of the exact point''s grid cell'
);
select is(pg_temp.create_tokens('vic'), 4, 'DB-CRE-01 creating used one of vic''s five tokens');

-- DB-CRE-02: anyone not verified and over 18 creates nothing, before their fields are looked at.

select tests.act_as('uma');
select is(pg_temp.try_create(), 'NOT_VERIFIED', 'DB-CRE-02 uma, onboarded but unverified, is refused');
select tests.act_as('pia');
select is(pg_temp.try_create(), 'NOT_VERIFIED', 'DB-CRE-02 pia, whose check is still running, is refused');
select tests.act_as('rex');
select is(pg_temp.try_create(), 'NOT_VERIFIED', 'DB-CRE-02 rex, whose verification was revoked, is refused');
select tests.act_as('ref');
select is(pg_temp.try_create(), 'NOT_VERIFIED', 'DB-CRE-02 ref, refused as under 18, is refused');
-- The cast has no verified profile that isn't over 18, so ref stands in for one.
select tests.stop_acting();
update public.profiles set verification_status = 'verified' where id = tests.id('ref');
select tests.act_as('ref');
select is(pg_temp.try_create(), 'NOT_VERIFIED', 'DB-CRE-02 a verified profile not marked over 18 is refused');
select tests.act_as('rex');
select is(
  pg_temp.try_create(details => pg_temp.details('{"title": "ab"}')), 'NOT_VERIFIED',
  'DB-CRE-02 verification is checked before the fields'
);
select tests.stop_acting();
select is_empty(
  $$
    select a.id from public.activities as a
    where a.host_id in (tests.id('uma'), tests.id('pia'), tests.id('rex'), tests.id('ref'))
    union all
    select b.user_id from private.rate_limit_buckets as b
    where b.user_id in (tests.id('uma'), tests.id('pia'), tests.id('rex'), tests.id('ref'))
  $$,
  'DB-CRE-02 nothing is created, and no refusal uses a token'
);

-- The rate limit comes first: an empty bucket refuses before anything else is looked at.
insert into private.rate_limit_buckets (user_id, action, tokens, refilled_at)
values (tests.id('uma'), 'create', 0, tests.seed_time()), (tests.id('sam'), 'create', 0, tests.seed_time());
select tests.act_as('uma');
select is(pg_temp.try_create(), 'RATE_LIMITED', 'DB-CRE-07 the rate limit is checked before verification');
select tests.act_as('sam');
select is(pg_temp.try_create(), 'RATE_LIMITED', 'DB-CRE-07 and before suspension');
select tests.stop_acting();
delete from private.rate_limit_buckets where user_id in (tests.id('uma'), tests.id('sam'));

-- DB-CRE-03: sam is suspended.

select tests.act_as('sam');
select is(pg_temp.try_create(), 'SUSPENDED', 'DB-CRE-03 sam, suspended, is refused');
select is(
  pg_temp.try_create(details => pg_temp.details('{"title": "ab"}')), 'SUSPENDED',
  'DB-CRE-03 suspension is checked before the fields'
);
select tests.stop_acting();
select is_empty(
  $$ select id from public.activities where host_id = tests.id('sam') and id <> tests.id('A7') $$,
  'DB-CRE-03 sam creates nothing'
);

-- A caller with no profile, which the sign-up trigger prevents, or an account being deleted.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "99999999-9999-4999-8999-999999999999", "role": "authenticated"}', true);
select is(pg_temp.try_create(), 'NOT_ALLOWED', 'DB-CRE-11 a caller with no profile is refused');
select tests.stop_acting();
update public.profiles set account_status = 'deleted' where id = tests.id('adm');
select tests.act_as('adm');
select is(pg_temp.try_create(), 'NOT_ALLOWED', 'DB-CRE-11 an account being deleted is refused');
select tests.stop_acting();
update public.profiles set account_status = 'active' where id = tests.id('adm');

select tests.act_as('anon');
select throws_ok(
  $$ select public.create_activity(gen_random_uuid(), pg_temp.details(), '{"lat": 38.7, "lng": -9.1}', null, null) $$,
  '42501', null,
  'DB-CRE-11 anon can''t call create_activity'
);
select tests.stop_acting();

-- DB-CRE-04: each rule at its limit and just past it. Refusals name the first failing field, in
-- the order create_activity checks them, and use no token.

create temporary table refusals (
  n serial, description text, details jsonb,
  meeting_point jsonb default '{"lat": 38.7114, "lng": -9.13}',
  meeting_note text default 'By the fountain', id uuid default gen_random_uuid(), expected text
);
insert into refusals (description, details, expected) values
  ('a title left out', pg_temp.details(without => 'title'), '{"title": "required"}'),
  ('a title of only spaces', pg_temp.details('{"title": "   "}'), '{"title": "required"}'),
  ('a title of 2 characters', pg_temp.details('{"title": "ab"}'), '{"title": "too_short"}'),
  ('a title of 81 characters', pg_temp.details(jsonb_build_object('title', repeat('t', 81))), '{"title": "too_long"}'),
  ('a title with a zero-width space', pg_temp.details('{"title": "Sun​set walk"}'), '{"title": "hidden_characters"}'),
  ('a title that isn''t text', pg_temp.details('{"title": 123}'), '{"title": "invalid"}'),
  ('a description of 1,001 characters', pg_temp.details(jsonb_build_object('description', repeat('d', 1001))), '{"description": "too_long"}'),
  ('a category left out', pg_temp.details(without => 'category'), '{"category": "required"}'),
  ('a category not in the list', pg_temp.details('{"category": "party"}'), '{"category": "invalid"}'),
  ('an empty category', pg_temp.details('{"category": ""}'), '{"category": "required"}'),
  ('a time zone left out', pg_temp.details(without => 'timezone'), '{"timezone": "required"}'),
  ('an unknown time zone', pg_temp.details('{"timezone": "Europe/Atlantis"}'), '{"timezone": "invalid"}'),
  ('a time zone in the wrong case', pg_temp.details('{"timezone": "europe/lisbon"}'), '{"timezone": "invalid"}'),
  ('an empty time zone', pg_temp.details('{"timezone": ""}'), '{"timezone": "required"}'),
  ('an empty start', pg_temp.details('{"starts_at": ""}'), '{"starts_at": "required"}'),
  ('a start whose UTC offset isn''t Lisbon''s then', pg_temp.details('{"starts_at": "2027-01-15T18:00:00+01:00"}'), '{"starts_at": "invalid"}'),
  ('an end whose UTC offset isn''t Lisbon''s then', pg_temp.details('{"ends_at": "2027-01-15T20:00:00+01:00"}'), '{"ends_at": "invalid"}'),
  ('a start left out', pg_temp.details(without => 'starts_at'), '{"starts_at": "required"}'),
  ('a start with no UTC offset', pg_temp.details('{"starts_at": "2027-01-15T18:00:00"}'), '{"starts_at": "invalid"}'),
  ('a start that isn''t a date', pg_temp.details('{"starts_at": "tomorrow"}'), '{"starts_at": "invalid"}'),
  ('a start on a day that doesn''t exist', pg_temp.details('{"starts_at": "2027-02-30T18:00:00Z"}'), '{"starts_at": "invalid"}'),
  ('a start 1 second short of 15 minutes ahead', pg_temp.details('{"starts_at": "2027-01-10T12:14:59Z"}'), '{"starts_at": "invalid"}'),
  ('a start 1 second past 60 days ahead', pg_temp.details('{"starts_at": "2027-03-11T12:00:01Z", "ends_at": "2027-03-11T13:00:00Z"}'), '{"starts_at": "invalid"}'),
  ('an end left out', pg_temp.details(without => 'ends_at'), '{"ends_at": "required"}'),
  ('an end equal to the start', pg_temp.details('{"ends_at": "2027-01-15T18:00:00Z"}'), '{"ends_at": "invalid"}'),
  ('an end before the start', pg_temp.details('{"ends_at": "2027-01-15T17:00:00Z"}'), '{"ends_at": "invalid"}'),
  ('an end 12 hours and 1 second after the start', pg_temp.details('{"ends_at": "2027-01-16T06:00:01Z"}'), '{"ends_at": "invalid"}'),
  ('an area left out', pg_temp.details(without => 'area_label'), '{"area_label": "required"}'),
  ('an area of 1 character', pg_temp.details('{"area_label": "A"}'), '{"area_label": "too_short"}'),
  ('an area of 61 characters', pg_temp.details(jsonb_build_object('area_label', repeat('a', 61))), '{"area_label": "too_long"}'),
  ('a group size left out', pg_temp.details(without => 'max_participants'), '{"max_participants": "required"}'),
  ('a group size of 0', pg_temp.details('{"max_participants": 0}'), '{"max_participants": "invalid"}'),
  ('a group size of 21', pg_temp.details('{"max_participants": 21}'), '{"max_participants": "invalid"}'),
  ('a group size of 1.5', pg_temp.details('{"max_participants": 1.5}'), '{"max_participants": "invalid"}'),
  ('a group size of -1', pg_temp.details('{"max_participants": -1}'), '{"max_participants": "invalid"}'),
  ('a group size that isn''t a number', pg_temp.details('{"max_participants": "5"}'), '{"max_participants": "invalid"}'),
  ('details left out altogether', null, '{"title": "required"}'),
  ('two fields wrong at once, naming only the first', pg_temp.details('{"title": "ab", "max_participants": 0}'), '{"title": "too_short"}'),
  ('a start and an area wrong at once, naming only the start', pg_temp.details('{"starts_at": "tomorrow", "area_label": "A"}'), '{"starts_at": "invalid"}');
insert into refusals (description, details, meeting_point, expected) values
  ('a meeting point left out', pg_temp.details(), null, '{"meeting_point": "required"}'),
  ('a latitude past 90', pg_temp.details(), '{"lat": 90.0000001, "lng": -9.13}', '{"meeting_point": "invalid"}'),
  ('a longitude past -180', pg_temp.details(), '{"lat": 38.7114, "lng": -180.0000001}', '{"meeting_point": "invalid"}'),
  ('a latitude written as text', pg_temp.details(), '{"lat": "38.7114", "lng": -9.13}', '{"meeting_point": "invalid"}'),
  ('a point with no longitude', pg_temp.details(), '{"lat": 38.7114}', '{"meeting_point": "invalid"}'),
  ('a point as a list', pg_temp.details(), '[38.7114, -9.13]', '{"meeting_point": "invalid"}'),
  ('a latitude too small for a double', pg_temp.details(), '{"lat": 1e-400, "lng": -9.13}', '{"meeting_point": "invalid"}');
insert into refusals (description, details, meeting_note, expected) values
  ('a meeting note of 201 characters', pg_temp.details(), repeat('n', 201), '{"meeting_note": "too_long"}');
insert into refusals (description, details, id, expected) values
  ('no id', pg_temp.details(), null, '{"id": "required"}');
grant select on refusals to authenticated;

select tests.act_as('vic');
select is(
  pg_temp.try_create(r.details, r.meeting_point, r.meeting_note, null, r.id),
  'INVALID_INPUT ' || r.expected,
  'DB-CRE-04 ' || r.description || ' is refused'
)
from refusals as r
order by r.n;

select is(
  pg_temp.try_create(details => pg_temp.details(jsonb_build_object(
    'title', 'Run', 'description', repeat('d', 1000), 'starts_at', '2027-01-10T12:15:00Z',
    'ends_at', '2027-01-11T00:15:00Z', 'area_label', 'Al', 'max_participants', 1)),
    meeting_point => '{"lat": -90, "lng": -180}', meeting_note => repeat('n', 200),
    id => 'e0000000-0000-4000-8000-000000000002'),
  'created',
  'DB-CRE-04 the lower limits are accepted: a title of 3, a description of 1,000, a start 15 minutes ahead lasting 12 hours, an area of 2, a group of 1, the south pole at 180 west and a note of 200'
);
select is(
  pg_temp.try_create(details => pg_temp.details(jsonb_build_object(
    'title', repeat('t', 80), 'starts_at', '2027-03-11T12:00:00Z', 'ends_at', '2027-03-11T12:00:01Z',
    'area_label', repeat('a', 60), 'max_participants', 20), 'description'),
    meeting_point => '{"lat": 90, "lng": 180}', meeting_note => null,
    id => 'e0000000-0000-4000-8000-000000000003'),
  'created',
  'DB-CRE-04 the upper limits are accepted: a title of 80, a start 60 days ahead lasting a second, an area of 60, a group of 20 and the north pole at 180 east'
);
select tests.stop_acting();

select set_eq(
  $$
    select char_length(a.title) as title, char_length(a.description) as description,
      char_length(a.area_label) as area_label, a.max_participants, char_length(l.meeting_note) as meeting_note
    from public.activities as a join public.activity_locations as l on l.activity_id = a.id
    where a.id in ('e0000000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000003')
  $$,
  $$ values (3, 1000, 2, 1, 200), (80, null, 60, 20, null) $$,
  'DB-CRE-04 both are stored as given, with no description or note as none'
);
select is(pg_temp.create_tokens('vic'), 2, 'DB-CRE-04 the refusals used no tokens: vic has used three, for three activities');

-- Clock changes in Europe/London: forward at 01:00 UTC on 28 March 2027, back at 01:00 UTC on
-- 31 October. The clock is pinned a week or so before each, so only the change can refuse a time.
select tests.set_clock('2027-03-20 12:00:00+00');
select tests.act_as('adm');
select is(
  pg_temp.try_create(details => pg_temp.details(
    '{"timezone": "Europe/London", "starts_at": "2027-03-28T01:30:00+00:00", "ends_at": "2027-03-28T04:00:00+01:00"}')),
  'INVALID_INPUT {"starts_at": "invalid"}',
  'DB-CRE-04 a start at 01:30 on the night the clocks go forward, a time that never happens, is refused'
);
select is(
  pg_temp.try_create(details => pg_temp.details(
    '{"timezone": "Europe/London", "starts_at": "2027-03-28T01:30:00+01:00", "ends_at": "2027-03-28T04:00:00+01:00"}')),
  'INVALID_INPUT {"starts_at": "invalid"}',
  'DB-CRE-04 whichever UTC offset it carries'
);
select is(
  pg_temp.try_create(details => pg_temp.details(
    '{"timezone": "Europe/London", "starts_at": "2027-03-28T00:00:00+00:00", "ends_at": "2027-03-28T01:30:00+00:00"}')),
  'INVALID_INPUT {"ends_at": "invalid"}',
  'DB-CRE-04 an end at 01:30 that night is refused too'
);
select tests.set_clock('2027-10-20 12:00:00+00');
select is(
  pg_temp.try_create(id => 'e0000000-0000-4000-8000-000000000011', details => pg_temp.details(
    '{"timezone": "Europe/London", "starts_at": "2027-10-31T01:30:00+01:00", "ends_at": "2027-10-31T03:00:00+00:00"}')),
  'created',
  'DB-CRE-04 a start at 01:30 on the night the clocks go back, which happens twice, is accepted as the first'
);
select is(
  pg_temp.try_create(details => pg_temp.details(
    '{"timezone": "Europe/London", "starts_at": "2027-10-31T01:30:00+00:00", "ends_at": "2027-10-31T03:00:00+00:00"}')),
  'created',
  'DB-CRE-04 and as the second'
);
select tests.stop_acting();
select tests.set_clock();

-- DB-CRE-05: sta, H1's owner, posts as the hostel.

select tests.act_as('sta');
select is(
  pg_temp.try_create(hostel_id => tests.id('H1'), id => 'e0000000-0000-4000-8000-000000000005'),
  'created',
  'DB-CRE-05 sta creates an event for H1'
);
select tests.stop_acting();
select row_eq(
  $$ select host_id, hostel_id from public.activities where id = 'e0000000-0000-4000-8000-000000000005' $$,
  row(tests.id('sta'), tests.id('H1')),
  'DB-CRE-05 it''s saved as H1''s event, hosted by sta'
);

-- DB-CRE-06: hostel events only from staff of an approved hostel, checked after the fields.

select tests.act_as('vic');
select is(pg_temp.try_create(hostel_id => tests.id('H1')), 'NOT_ALLOWED', 'DB-CRE-06 vic, not H1''s staff, can''t post for H1');
select is(
  pg_temp.try_create(details => pg_temp.details('{"title": "ab"}'), hostel_id => tests.id('H1')),
  'INVALID_INPUT {"title": "too_short"}',
  'DB-CRE-06 the fields are checked before the hostel'
);
select tests.act_as('bea');
select is(pg_temp.try_create(hostel_id => tests.id('H2')), 'NOT_ALLOWED', 'DB-CRE-06 bea can''t post for H2, her pending application');
select tests.stop_acting();
insert into public.hostel_staff (hostel_id, user_id, staff_role) values (tests.id('H2'), tests.id('bea'), 'owner');
select tests.act_as('bea');
select is(
  pg_temp.try_create(hostel_id => tests.id('H2')), 'NOT_ALLOWED',
  'DB-CRE-06 nor could anyone listed as its staff, while it''s pending'
);
select tests.act_as('sta');
select is(
  pg_temp.try_create(hostel_id => '99999999-9999-4999-8999-999999999999'), 'NOT_ALLOWED',
  'DB-CRE-06 a hostel that doesn''t exist is refused the same way'
);
select tests.stop_acting();
delete from public.hostel_staff where hostel_id = tests.id('H2');
select is_empty(
  $$
    select id from public.activities
    where hostel_id is not null and id not in (tests.id('A6'), 'e0000000-0000-4000-8000-000000000005')
  $$,
  'DB-CRE-06 no other hostel event is created'
);
select is(
  pg_temp.create_tokens('vic') || ', ' || coalesce(pg_temp.create_tokens('bea')::text, 'no bucket') || ', ' || pg_temp.create_tokens('sta'),
  '2, no bucket, 4',
  'DB-CRE-06 and the refusals use no tokens'
);

-- DB-CRE-07: five at once, then a sixth straight after.

select tests.act_as('hal');
select is(
  (select string_agg(pg_temp.try_create(), ', ') from generate_series(1, 5)),
  'created, created, created, created, created',
  'DB-CRE-07 hal creates five activities straight away'
);
select is(pg_temp.try_create(), 'RATE_LIMITED', 'DB-CRE-07 a sixth straight after is refused');
select tests.stop_acting();
select is(
  (select count(*)::integer from public.activities where host_id = tests.id('hal')),
  8,
  'DB-CRE-07 hal hosts his three seeded activities and the five new ones, not a sixth'
);

-- DB-CRE-08: an error after the activity row is written leaves nothing behind.

create function pg_temp.fail_after_activity() returns trigger
  language plpgsql
as $$
begin
  raise exception 'forced failure after the activity row';
end;
$$;
create trigger fail_after_activity before insert on public.activity_locations
  for each row execute function pg_temp.fail_after_activity();

select tests.act_as('vic');
select is(
  pg_temp.try_create(id => 'e0000000-0000-4000-8000-000000000008'),
  'forced failure after the activity row',
  'DB-CRE-08 a call that fails once the activity row is written is refused'
);
select tests.stop_acting();
drop trigger fail_after_activity on public.activity_locations;
select is_empty(
  $$
    select id from public.activities where id = 'e0000000-0000-4000-8000-000000000008'
    union all
    select activity_id from public.activity_locations where activity_id = 'e0000000-0000-4000-8000-000000000008'
  $$,
  'DB-CRE-08 the activity, its exact point and its public point roll back together'
);
select is(pg_temp.create_tokens('vic'), 2, 'DB-CRE-08 and so does the token');

-- DB-CRE-09: the public point is the exact one snapped to the grid.

select is_empty(
  $$
    select a.id
    from public.activities as a
    join public.activity_locations as l on l.activity_id = a.id
    where pg_temp.lng_lat(a.approx_location) <> pg_temp.lng_lat(private.snap_to_grid(l.location))
  $$,
  'DB-CRE-09 every activity''s public point is its exact point snapped to the grid, the seeded ones too'
);

-- The grid's points: exact longitude and latitude, then the public point's. location.test.ts in
-- packages/contracts reads this table and holds snapToGrid() to the same points, so the two
-- implementations give the same answer. Written as JavaScript prints numbers, which Postgres reads
-- back as the same doubles.
create temporary table grid_points (lng float8, lat float8, public_lng float8, public_lat float8);
-- grid points start
insert into grid_points values
  (-9.13, 38.7114, -9.125280358859328, 38.715),
  (-9.1299, 38.7119, -9.125280358859328, 38.715),
  (-9.1462, 38.7125, -9.150913168856135, 38.715),
  (-9.1393, 38.7139, -9.138096763857732, 38.715),
  (-9.1366, 38.7105, -9.138096763857732, 38.715),
  (-9.1446, 38.706, -9.149610223187267, 38.705),
  (-9.1308, 38.7172, -9.125280358859328, 38.715),
  (-9.1494, 38.7166, -9.150913168856135, 38.715),
  (0.004, 0.004, 0, 0.005),
  (0.004, -0.004, 0, -0.005),
  (-0.004, -0.004, 0, -0.005),
  (-58.3816, -34.6037, -58.3780500151868, -34.605),
  (-58.3816, -34.60999, -58.3780500151868, -34.605),
  (-58.3816, -34.61001, -58.38593175144294, -34.615),
  (-58.38412483423104, -34.6037, -58.39019945327529, -34.605),
  (-58.384124634231036, -34.6037, -58.3780500151868, -34.605),
  (180, 90, 120, 89.995),
  (-180, -90, -120, -89.995),
  (180, -90, 120, -89.995),
  (0, 0, 0, 0.005);
-- grid points end

select is_empty(
  $$
    select g.lng, g.lat
    from grid_points as g
    where pg_temp.lng_lat(private.snap_to_grid(
        extensions.st_setsrid(extensions.st_makepoint(g.lng, g.lat), 4326)::extensions.geography))
      <> array[g.public_lng, g.public_lat]
  $$,
  'DB-CRE-09 each point snaps to the middle of its own cell, with points either side of a cell edge, south and west of zero included, in different cells'
);

-- The only step that could round differently in another engine is the cosine that sets how many
-- cells a row has. Each row's count, read back from where its first cell's middle falls, for all
-- 18,000 rows; location.test.ts checks its own counts give the same digest.
select is(
  (select md5(string_agg(round(180 / (extensions.st_x(private.snap_to_grid(
       extensions.st_setsrid(extensions.st_makepoint(-180, (r + 0.5) / 100), 4326)::extensions.geography
     )::extensions.geometry) + 180))::text, ',' order by r))
   from generate_series(-9000, 8999) as r),
  'e1fc2329d722f86788e061d4b88dcc82',
  'DB-CRE-09 every row of the grid has the number of cells snapToGrid() gives it'
);

-- DB-CRE-10: a retry with the same id gives back the activity it made, and makes nothing else.

select tests.act_as('vic');
select row_eq(
  $$
    select id, title, pg_temp.lng_lat(approx_location)
    from public.create_activity('e0000000-0000-4000-8000-000000000001',
      pg_temp.details('{"title": "Something else entirely"}'), '{"lat": 41.1413, "lng": -8.611}', 'Elsewhere', null)
  $$,
  row('e0000000-0000-4000-8000-000000000001'::uuid, 'Caf' || U&'\00e9' || ' crawl in Alfama',
      array[-9.125280358859328, 38.715]::float8[]),
  'DB-CRE-10 vic sending the same id again gets the activity it made, unchanged'
);
select tests.stop_acting();
select is(
  (select meeting_note from public.activity_locations where activity_id = 'e0000000-0000-4000-8000-000000000001'),
  'By the tiled bench',
  'DB-CRE-10 its exact meeting point is unchanged'
);
select is(pg_temp.create_tokens('vic'), 2, 'DB-CRE-10 and the retry uses no token');

update private.rate_limit_buckets set tokens = 0 where user_id = tests.id('vic') and action = 'create';
select tests.act_as('vic');
select is(
  pg_temp.try_create(id => 'e0000000-0000-4000-8000-000000000001'), 'created',
  'DB-CRE-10 the retry is recognised before the rate limit, so it succeeds with no tokens left'
);
select is(pg_temp.try_create(), 'RATE_LIMITED', 'DB-CRE-10 while a new activity is refused');
select tests.stop_acting();
update private.rate_limit_buckets set tokens = 2 where user_id = tests.id('vic') and action = 'create';

select tests.act_as('sta');
select is(
  pg_temp.try_create(id => 'e0000000-0000-4000-8000-000000000001'), 'NOT_ALLOWED',
  'DB-CRE-10 someone else sending vic''s id is refused'
);
select tests.act_as('uma');
select is(
  pg_temp.try_create(id => 'e0000000-0000-4000-8000-000000000001'), 'NOT_VERIFIED',
  'DB-CRE-10 after the other checks, so it tells an unverified caller nothing about the id'
);
select tests.stop_acting();
select is(pg_temp.create_tokens('sta'), 4, 'DB-CRE-10 and sta''s refused call used no token');

-- Only an active host's retry is recognised first; anyone else's goes through the checks.
select tests.act_as('sam');
select is(pg_temp.try_create(id => tests.id('A7')), 'SUSPENDED', 'DB-CRE-10 sam, suspended, retrying A7''s id is refused');
select tests.stop_acting();
update public.profiles set account_status = 'deleted' where id = tests.id('adm');
select tests.act_as('adm');
select is(
  pg_temp.try_create(id => 'e0000000-0000-4000-8000-000000000011'), 'NOT_ALLOWED',
  'DB-CRE-10 an account being deleted, retrying its own activity''s id, is refused'
);
select tests.stop_acting();
update public.profiles set account_status = 'active' where id = tests.id('adm');
select is(
  coalesce(pg_temp.create_tokens('sam')::text, 'no bucket') || ', ' || pg_temp.create_tokens('adm'),
  'no bucket, 3',
  'DB-CRE-10 neither uses a token'
);

-- The host's reads: their own activities and exact meeting points, while their account is active.

select tests.act_as('vic');
select set_eq(
  $$ select id from public.activities $$,
  $$ values (tests.id('A3')), (tests.id('A5')), ('e0000000-0000-4000-8000-000000000001'::uuid),
            ('e0000000-0000-4000-8000-000000000002'::uuid), ('e0000000-0000-4000-8000-000000000003'::uuid) $$,
  'DB-RLS-38 vic reads the activities he hosts, and no others yet'
);
select is(
  (select meeting_note from public.activity_locations where activity_id = 'e0000000-0000-4000-8000-000000000001'),
  'By the tiled bench',
  'DB-RLS-38 vic reads the exact meeting point of an activity he hosts'
);
select set_eq(
  $$ select activity_id from public.activity_locations $$,
  $$ select id from public.activities where host_id = tests.id('vic') $$,
  'DB-RLS-38 vic reads exact meeting points only for the activities he hosts'
);
select tests.act_as('hal');
select is_empty(
  $$
    select id from public.activities where id = 'e0000000-0000-4000-8000-000000000001'
    union all
    select activity_id from public.activity_locations where activity_id = 'e0000000-0000-4000-8000-000000000001'
  $$,
  'DB-RLS-38 hal, verified, reads neither vic''s activity nor its exact meeting point'
);
select tests.act_as('sam');
select is_empty(
  $$ select id from public.activities union all select activity_id from public.activity_locations $$,
  'DB-RLS-38 sam, a suspended host, reads neither his activity nor its exact meeting point'
);
select tests.stop_acting();

-- DB-RLS-10: no client writes activities or exact meeting points except through create_activity.

select tests.act_as('hal');
select throws_ok(
  $$
    insert into public.activities (host_id, title, category, starts_at, ends_at, timezone, area_label,
                                   approx_location, max_participants)
    values (auth.uid(), 'Direct insert', 'food', '2027-01-15 18:00+00', '2027-01-15 20:00+00',
            'Europe/Lisbon', 'Baixa', 'SRID=4326;POINT(-9.1366 38.7105)', 4)
  $$,
  '42501', null,
  'DB-RLS-10 hal can''t insert an activity directly'
);
select throws_ok(
  format($$ update public.activities set title = 'Changed directly' where id = %L $$, tests.id('A1')),
  '42501', null,
  'DB-RLS-10 hal can''t update his own activity directly'
);
select tests.stop_acting();

select is_empty(
  $$
    select r.rolname || ': ' || p.privilege || ' on ' || c.relname
    from pg_class as c
    cross join (values ('anon'), ('authenticated')) as r (rolname)
    cross join unnest(array['INSERT', 'UPDATE', 'DELETE']) as p (privilege)
    where c.oid in ('public.activities'::regclass, 'public.activity_locations'::regclass)
      and (has_table_privilege(r.rolname, c.oid, p.privilege)
           or (p.privilege <> 'DELETE' and has_any_column_privilege(r.rolname, c.oid, p.privilege)))
  $$,
  'DB-RLS-10 no client role holds insert, update or delete on either table, or on any column of them'
);

select * from finish();
rollback;
