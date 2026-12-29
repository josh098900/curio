-- update_activity (T35). Uses the seed cast, with the clock pinned to the seed's time, Sunday 10
-- January 2027, 12:00 UTC. A1 is hal's, on Monday from 18:00 to 20:00 with 6 places; sta, rex
-- (verification revoked) and sam (suspended) are going.
begin;
create extension if not exists pgtap with schema extensions;
select plan(83);

select tests.set_clock();

-- Changes an activity as a fixture, as a request to the Data API would: 'done', or the error's code
-- with any field details, such as 'INVALID_INPUT {"title": "too_short"}'.
create function pg_temp.try_update(person text, activity uuid, changes jsonb) returns text
  language plpgsql
as $$
declare
  answer text := 'done';
  error_detail text;
begin
  perform tests.act_as(person);
  begin
    perform public.update_activity(activity, changes);
  exception when others then
    get stacked diagnostics error_detail = pg_exception_detail;
    answer := sqlerrm || coalesce(' ' || nullif(error_detail, ''), '');
  end;
  perform tests.stop_acting();
  return answer;
end;
$$;

-- A1 as stored, with its meeting point and note.
create function pg_temp.a1() returns jsonb
  language sql
as $$
  select to_jsonb(a) || jsonb_build_object(
    'lat', extensions.st_y(l.location::extensions.geometry), 'lng', extensions.st_x(l.location::extensions.geometry),
    'meeting_note', l.meeting_note)
  from public.activities as a
  join public.activity_locations as l on l.activity_id = a.id
  where a.id = tests.id('A1')
$$;

-- Who has been told that an activity changed since this was last asked, such as 'rex sta'.
create function pg_temp.told() returns text
  language sql
as $$
  with told as (
    delete from private.outbox_events where type = 'activity_changed' returning payload
  )
  select string_agg(f.name, ' ' order by f.name)
  from told
  join unnest(array['vic', 'hal', 'bea', 'sam', 'rex', 'sta', 'adm']) as f (name)
    on told.payload = jsonb_build_object('activity_id', tests.id('A1'), 'user_id', tests.id(f.name))
$$;

create temporary table at_start as select pg_temp.a1() as a1;

-- DB-UPD-01: only the title.

select is(pg_temp.try_update('hal', tests.id('A1'), '{"title": "  Sunrise walk  "}'), 'done', 'DB-UPD-01 hal changes A1''s title');
select is(
  pg_temp.a1(), (select a1 || '{"title": "Sunrise walk"}' from at_start),
  'DB-UPD-01 it''s stored trimmed, and nothing else changes'
);
select is_empty('select * from private.outbox_events', 'DB-UPD-01 nobody is told');

-- DB-UPD-02: the time or the pin moves.

select is(
  pg_temp.try_update('hal', tests.id('A1'), '{"starts_at": "2027-01-11T18:30:00+00:00"}'), 'done',
  'DB-UPD-02 hal moves A1''s start'
);
select is(
  pg_temp.a1() - 'title',
  (
    select (a1 - 'title') || jsonb_build_object(
      'starts_at', '2027-01-11 18:30:00+00'::timestamptz, 'time_changed_at', tests.seed_time())
    from at_start
  ),
  'DB-UPD-02 which records when, and changes nothing else'
);
select is(pg_temp.told(), 'rex sta', 'DB-UPD-02 everyone going is told, rex included, but not sam, who is suspended');

select tests.set_clock('2027-01-10 13:00:00+00');
select is(
  pg_temp.try_update('hal', tests.id('A1'), '{"starts_at": "2027-01-11T18:30:00+00:00"}'), 'done',
  'DB-UPD-02 the same change again succeeds'
);
select is(pg_temp.told(), null, 'DB-UPD-02 and tells nobody');
select is(
  (pg_temp.a1() ->> 'time_changed_at')::timestamptz, tests.seed_time(),
  'DB-UPD-02 nor is the time recorded as changed again'
);

select is(
  pg_temp.try_update('hal', tests.id('A1'), '{"ends_at": "2027-01-11T21:00:00+00:00"}'), 'done',
  'DB-UPD-02 hal moves its end alone'
);
select is(pg_temp.told(), 'rex sta', 'DB-UPD-02 which they''re told too');
select is(
  (pg_temp.a1() ->> 'time_changed_at')::timestamptz, '2027-01-10 13:00:00+00',
  'DB-UPD-02 and counts as a change of time'
);

select tests.set_clock('2027-01-10 14:00:00+00');
select is(
  pg_temp.try_update('hal', tests.id('A1'), '{"meeting_point": {"lat": 38.7251, "lng": -9.13}}'), 'done',
  'DB-UPD-02 hal moves the pin'
);
select is(pg_temp.told(), 'rex sta', 'DB-UPD-02 and they''re told');
select row_eq(
  $$ select (pg_temp.a1() ->> 'lat')::float8, (pg_temp.a1() ->> 'lng')::float8, pg_temp.a1() ->> 'meeting_note' $$,
  row(38.7251::float8, -9.13::float8, 'By the tiled bench at the viewpoint'::text),
  'DB-UPD-02 the exact point moves, and keeps its note'
);
select ok(
  (
    select a.approx_location operator(extensions.=) private.snap_to_grid(l.location)
      and a.approx_location::text <> (select a1 ->> 'approx_location' from at_start)
    from public.activities as a
    join public.activity_locations as l on l.activity_id = a.id
    where a.id = tests.id('A1')
  ),
  'DB-UPD-02 and the public point with it'
);
select is(
  (pg_temp.a1() ->> 'time_changed_at')::timestamptz, '2027-01-10 13:00:00+00',
  'DB-UPD-02 a new place isn''t a change of time'
);

update public.activity_participants set status = 'left' where activity_id = tests.id('A1') and user_id = tests.id('sta');
update public.activity_participants set status = 'removed' where activity_id = tests.id('A1') and user_id = tests.id('rex');
insert into public.activity_participants (activity_id, user_id, status) values (tests.id('A1'), tests.id('vic'), 'joined');
select is(
  pg_temp.try_update('hal', tests.id('A1'), '{"starts_at": "2027-01-11T19:00:00+00:00"}'), 'done',
  'DB-UPD-02 hal moves it again, once sta has left, rex has been removed and vic has joined'
);
select is(pg_temp.told(), 'vic', 'DB-UPD-02 and only vic is told');

update public.activity_participants set status = 'joined' where activity_id = tests.id('A1');
delete from public.activity_participants where activity_id = tests.id('A1') and user_id = tests.id('vic');

-- DB-UPD-03 and DB-UPD-04: the host, and the staff of the hostel it's for.

update public.activities set host_id = tests.id('hal') where id = tests.id('A6');
select is(
  pg_temp.try_update('sta', tests.id('A6'), '{"title": "Pub quiz"}'), 'done',
  'DB-UPD-03 sta changes an event of her hostel, though hal hosts it'
);
select is(
  pg_temp.try_update('vic', tests.id('A6'), '{"title": "Pub quiz"}'), 'NOT_ALLOWED',
  'DB-UPD-03 vic, who isn''t staff, can''t'
);
select is(
  pg_temp.try_update('vic', tests.id('A1'), '{"title": "Mine now"}'), 'NOT_ALLOWED',
  'DB-UPD-04 vic can''t change A1'
);
select is(
  pg_temp.try_update('sta', tests.id('A1'), '{"title": "Mine now"}'), 'NOT_ALLOWED',
  'DB-UPD-04 nor can sta, who''s going'
);

-- DB-UPD-05: too late.

select is(pg_temp.try_update('hal', tests.id('A4'), '{"title": "Tea"}'), 'CLOSED', 'DB-UPD-05 hal can''t change A4, which has started');
select is(pg_temp.try_update('vic', tests.id('A3'), '{"title": "Tea"}'), 'CLOSED', 'DB-UPD-05 nor vic A3, which he cancelled');
select tests.set_clock('2027-01-11 19:00:00+00');
select is(
  pg_temp.try_update('hal', tests.id('A1'), '{"title": "Tea"}'), 'CLOSED',
  'DB-UPD-05 nor hal A1 at exactly its start time'
);
select tests.set_clock();

-- DB-UPD-06 and DB-UPD-07: three are going, sam among them.

select is(
  pg_temp.try_update('hal', tests.id('A1'), '{"max_participants": 2}'), 'INVALID_INPUT {"max_participants": "invalid"}',
  'DB-UPD-06 A1 can''t have fewer places than people going'
);
select is(pg_temp.try_update('hal', tests.id('A1'), '{"max_participants": 3}'), 'done', 'DB-UPD-07 it can have as many');
select is(
  (select status from public.activity_status where activity_id = tests.id('A1')), 'full',
  'DB-UPD-07 and is then full'
);
select is(pg_temp.told(), null, 'DB-UPD-07 which nobody is told');

-- DB-UPD-09: each field at its limit, then just past it.

create function pg_temp.text_of(field text, length integer) returns jsonb
  language sql
  as $$ select jsonb_build_object(field, repeat('t', length)) $$;

create temporary table before_limits as select pg_temp.a1() as a1;
select is(pg_temp.try_update('hal', tests.id('A1'), f.changes), 'INVALID_INPUT ' || f.expected, 'DB-UPD-09 refused: ' || f.description)
from (values
  ('an empty title', '{"title": " "}', '{"title": "required"}'),
  ('a title of 2 characters', pg_temp.text_of('title', 2), '{"title": "too_short"}'),
  ('a title of 81 characters', pg_temp.text_of('title', 81), '{"title": "too_long"}'),
  ('a title with a zero-width space', '{"title": "Sun\u200bset"}', '{"title": "hidden_characters"}'),
  ('a description of 1,001 characters', pg_temp.text_of('description', 1001), '{"description": "too_long"}'),
  ('an unknown category', '{"category": "party"}', '{"category": "invalid"}'),
  ('an unknown time zone', '{"timezone": "Europe/Atlantis"}', '{"timezone": "invalid"}'),
  ('an empty start', '{"starts_at": null}', '{"starts_at": "required"}'),
  ('a start whose UTC offset isn''t Lisbon''s then', '{"starts_at": "2027-01-11T18:00:00+01:00"}', '{"starts_at": "invalid"}'),
  ('a start 1 second short of 15 minutes ahead', '{"starts_at": "2027-01-10T12:14:59Z"}', '{"starts_at": "invalid"}'),
  ('a start 1 second past 60 days ahead', '{"starts_at": "2027-03-11T12:00:01Z"}', '{"starts_at": "invalid"}'),
  ('a start after the end it had', '{"starts_at": "2027-01-11T21:30:00Z"}', '{"ends_at": "invalid"}'),
  ('an end 1 second past 12 hours after the start', '{"ends_at": "2027-01-12T07:00:01Z"}', '{"ends_at": "invalid"}'),
  ('an area of 1 character', pg_temp.text_of('area_label', 1), '{"area_label": "too_short"}'),
  ('an area of 61 characters', pg_temp.text_of('area_label', 61), '{"area_label": "too_long"}'),
  ('no group size', '{"max_participants": null}', '{"max_participants": "required"}'),
  ('a group size of 0', '{"max_participants": 0}', '{"max_participants": "invalid"}'),
  ('a group size of 21', '{"max_participants": 21}', '{"max_participants": "invalid"}'),
  ('no meeting point', '{"meeting_point": null}', '{"meeting_point": "required"}'),
  ('a meeting point past a pole', '{"meeting_point": {"lat": 90.1, "lng": 0}}', '{"meeting_point": "invalid"}'),
  ('a note of 201 characters', pg_temp.text_of('meeting_note', 201), '{"meeting_note": "too_long"}'),
  ('a note that isn''t text', '{"meeting_note": 5}', '{"meeting_note": "invalid"}'),
  ('changes that aren''t fields', '[]', '{"title": "required"}')
) as f (description, changes, expected);
select is(pg_temp.a1(), (select a1 from before_limits), 'DB-UPD-09 no refusal changed anything');

select is(pg_temp.try_update('hal', tests.id('A1'), f.changes), 'done', 'DB-UPD-09 accepted: ' || f.description)
from (values
  ('no changes', '{}'::jsonb),
  ('a title of 3 characters', pg_temp.text_of('title', 3)),
  ('a title of 80 characters', pg_temp.text_of('title', 80)),
  ('a description of 1,000 characters', pg_temp.text_of('description', 1000)),
  ('an empty description', '{"description": ""}'),
  ('another category', '{"category": "food"}'),
  ('an area of 2 characters', pg_temp.text_of('area_label', 2)),
  ('an area of 60 characters', pg_temp.text_of('area_label', 60)),
  ('a new area name', '{"area_label": "Graça"}'),
  ('a note of 200 characters', pg_temp.text_of('meeting_note', 200)),
  ('a new note', '{"meeting_note": "By the kiosk"}'),
  ('a new time zone alone', '{"timezone": "Europe/Madrid"}')
) as f (description, changes);
select is(
  pg_temp.a1(),
  (
    select a1 || jsonb_build_object(
      'title', repeat('t', 80), 'description', null, 'category', 'food', 'area_label', 'Graça',
      'meeting_note', 'By the kiosk', 'timezone', 'Europe/Madrid')
    from before_limits
  ),
  'DB-UPD-09 each changed only its own field, so a new time zone moves no time'
);
select is(pg_temp.told(), null, 'DB-UPD-09 and nobody is told of any of them');

create temporary table before_ignored as select pg_temp.a1() as a1;
select is(
  pg_temp.try_update('hal', tests.id('A1'), jsonb_build_object(
    'id', gen_random_uuid(), 'host_id', tests.id('vic'), 'hostel_id', tests.id('H1'), 'cancelled_at', '2027-01-10T12:00:00Z',
    'cancel_reason', 'Mine', 'created_at', '2027-01-10T12:00:00Z', 'time_changed_at', null)),
  'done', 'DB-UPD-09 fields that can''t be changed are ignored'
);
select is(pg_temp.a1(), (select a1 from before_ignored), 'DB-UPD-09 and stay as they were');

-- Nobody is going to A6, so it can have a single place.
select is(pg_temp.try_update('sta', tests.id('A6'), f.changes), 'done', 'DB-UPD-09 accepted: ' || f.description)
from (values
  ('a group size of 1', '{"max_participants": 1}'::jsonb),
  ('a group size of 20', '{"max_participants": 20}'),
  ('a start exactly 60 days ahead, and an end exactly 12 hours after it',
   '{"starts_at": "2027-03-11T12:00:00Z", "ends_at": "2027-03-12T00:00:00Z"}')
) as f (description, changes);

-- DB-UPD-09: ten minutes before the start, 19:00 in UTC and 20:00 in Madrid.

select tests.set_clock('2027-01-11 18:50:00+00');
select is(
  pg_temp.try_update('hal', tests.id('A1'), '{"title": "Sunrise walk", "starts_at": "2027-01-11T20:00:00+01:00"}'), 'done',
  'DB-UPD-09 a start left as it was isn''t held to 15 minutes ahead again'
);
select is(
  pg_temp.try_update('hal', tests.id('A1'), '{"starts_at": "2027-01-11T20:04:00+01:00"}'),
  'INVALID_INPUT {"starts_at": "invalid"}', 'DB-UPD-09 but one that moves is'
);
select is(
  pg_temp.try_update('hal', tests.id('A1'), '{"starts_at": "2027-01-11T20:05:00+01:00"}'), 'done',
  'DB-UPD-09 and can move to exactly 15 minutes ahead'
);
select tests.set_clock();

-- DB-UPD-10: activities the caller can't see, and the order of the checks.

select is(
  pg_temp.try_update('bea', tests.id('A1'), '{"title": ""}'), 'NOT_FOUND',
  'DB-UPD-10 bea, whom hal blocked, finds no A1'
);
select is(pg_temp.try_update('nova', tests.id('A1'), '{}'), 'NOT_FOUND', 'DB-UPD-10 nor does nova, who hasn''t onboarded');
select is(pg_temp.try_update('sam', tests.id('A7'), '{}'), 'NOT_FOUND', 'DB-UPD-10 nor sam, suspended, the activity he hosts');
select is(pg_temp.try_update('hal', gen_random_uuid(), '{}'), 'NOT_FOUND', 'DB-UPD-10 nor hal one that doesn''t exist');
select is(
  pg_temp.try_update('vic', tests.id('A4'), '{"title": ""}'), 'NOT_ALLOWED',
  'DB-UPD-10 vic hears that A4 isn''t his before that it has started'
);
select is(
  pg_temp.try_update('hal', tests.id('A4'), '{"title": ""}'), 'CLOSED',
  'DB-UPD-10 and hal that it has started before that a field is wrong'
);
select tests.act_as('anon');
select throws_ok(
  $$ select public.update_activity('a0000000-0000-4000-8000-000000000001', '{}') $$, '42501', null,
  'DB-UPD-10 anon can''t call it'
);
select tests.stop_acting();

select * from finish();
rollback;
