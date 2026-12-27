-- Searching for activities near a place (T28): what's found and in what order, the filters, the
-- pages, and public points only. Uses the seed cast, with the clock pinned to the seed's time,
-- Sunday 10 January 2027, 12:00 UTC. Activities made here sit away from the seed's, which are all
-- in Lisbon.
begin;
create extension if not exists pgtap with schema extensions;
select plan(56);

select tests.set_clock();

-- The titles found around a place, in order, or null for none. It starts at A1's viewpoint.
create function pg_temp.found(
  filters jsonb default null, lat float8 default 38.7114, lng float8 default -9.13, radius_km float8 default 5
) returns text
  language sql
as $$
  select string_agg(n.title, ', ' order by n.ordinality)
  from public.nearby_activities(found.lat, found.lng, found.radius_km, found.filters) with ordinality as n;
$$;

-- What a search answers: 'accepted', or the error's code and field, such as
-- 'INVALID_INPUT {"lat": "invalid"}'.
create function pg_temp.answer(
  lat float8 default 38.7114, lng float8 default -9.13, radius_km float8 default 5,
  filters jsonb default null, cursor jsonb default null, page_size integer default 20
) returns text
  language plpgsql
as $$
declare
  error_message text;
  error_detail text;
begin
  perform public.nearby_activities(answer.lat, answer.lng, answer.radius_km, answer.filters, answer.cursor,
                                   answer.page_size);
  return 'accepted';
exception when others then
  get stacked diagnostics error_message = message_text, error_detail = pg_exception_detail;
  return error_message || ' ' || error_detail;
end;
$$;

-- An activity of hal's, with its public point exactly where it's put.
create function pg_temp.add_activity(
  title text, point extensions.geography, starts_at timestamptz default '2027-01-12 18:00:00+00',
  timezone text default 'UTC'
) returns void
  language sql
as $$
  insert into public.activities
    (host_id, title, category, starts_at, ends_at, timezone, area_label, approx_location, max_participants)
  values (tests.id('hal'), title, 'food', starts_at, starts_at + interval '1 hour', timezone, 'Somewhere', point, 5);
$$;

grant execute on all functions in schema pg_temp to authenticated;

-- DB-NEAR-01, DB-NEAR-04, DB-NEAR-05 and DB-NEAR-06: open activities, soonest first. All seven of the
-- seed's are within the radius.

select tests.act_as('vic');
select is(
  pg_temp.found(), 'Sunset walk in Alfama, Tapas crawl, Hostel quiz night',
  'DB-NEAR-01, DB-NEAR-04 and DB-NEAR-05 vic finds A1, A2 and A6, soonest first, and nothing cancelled, started, finished or by a suspended host'
);
select is(
  (select n.status from public.nearby_activities(38.7114, -9.13, 5) as n where n.id = tests.id('A2')), 'full',
  'DB-NEAR-06 A2 is found, marked full'
);
select ok(
  (
    select bool_and(to_jsonb(n) @> to_jsonb(s))
    from public.nearby_activities(38.7114, -9.13, 5) as n
    cross join lateral public.activity_public_summary(n.id) as s
  ),
  'DB-NEAR-01 each comes with its public summary'
);
select tests.set_clock('2027-01-11 18:00:00+00');
select is(
  pg_temp.found(), 'Tapas crawl, Hostel quiz night', 'DB-NEAR-04 an activity is no longer found once it starts'
);
select tests.stop_acting();
select tests.set_clock();

-- DB-NEAR-02: the radius, measured to the public point.

select pg_temp.add_activity('Just inside', extensions.st_project('SRID=4326;POINT(-8.61 41.15)', 4999, radians(30)));
select pg_temp.add_activity('Just outside', extensions.st_project('SRID=4326;POINT(-8.61 41.15)', 5001, radians(30)));
select tests.act_as('vic');
select is(pg_temp.found(lat => 41.15, lng => -8.61), 'Just inside', 'DB-NEAR-02 only the one inside the radius');
select is(
  (select n.distance_m from public.nearby_activities(41.15, -8.61, 5) as n), 4999,
  'DB-NEAR-02 with its distance in metres'
);

-- DB-NEAR-03: the place and the radius.

select is(
  pg_temp.answer(lat => v.lat, lng => v.lng, radius_km => v.radius_km), v.answer,
  format('DB-NEAR-03 latitude %s, longitude %s, radius %s: %s', v.lat, v.lng, v.radius_km, v.answer)
)
from (values
  (38.7, -9.1, 0::float8, 'INVALID_INPUT {"radius_km": "invalid"}'),
  (38.7, -9.1, 51, 'INVALID_INPUT {"radius_km": "invalid"}'),
  (38.7, -9.1, null, 'INVALID_INPUT {"radius_km": "invalid"}'),
  (38.7, -9.1, 1, 'accepted'),
  (38.7, -9.1, 50, 'accepted'),
  (91, -9.1, 5, 'INVALID_INPUT {"lat": "invalid"}'),
  (-91, -9.1, 5, 'INVALID_INPUT {"lat": "invalid"}'),
  (null, -9.1, 5, 'INVALID_INPUT {"lat": "invalid"}'),
  ('NaN', -9.1, 5, 'INVALID_INPUT {"lat": "invalid"}'),
  (38.7, 181, 5, 'INVALID_INPUT {"lng": "invalid"}'),
  (38.7, -181, 5, 'INVALID_INPUT {"lng": "invalid"}'),
  (38.7, null, 5, 'INVALID_INPUT {"lng": "invalid"}'),
  (90, 180, 5, 'accepted')
) as v (lat, lng, radius_km, answer);

-- DB-NEAR-05: a host who blocked the caller.

select tests.act_as('bea');
select is(pg_temp.found(), 'Hostel quiz night', 'DB-NEAR-05 bea doesn''t find the activities of hal, who blocked her');
-- DB-NEAR-07: public points only.

select tests.act_as('vic');
select results_eq(
  $$ select n.id, n.approx_lng, n.approx_lat from public.nearby_activities(38.7114, -9.13, 5) as n order by n.id $$,
  $$
    select a.id, extensions.st_x(a.approx_location::extensions.geometry),
      extensions.st_y(a.approx_location::extensions.geometry)
    from public.activities as a
    where a.id in (tests.id('A1'), tests.id('A2'), tests.id('A6'))
    order by a.id
  $$,
  'DB-NEAR-07 each has its public point'
);
select tests.stop_acting();
create temporary table exact_points as
select extensions.st_x(l.location::extensions.geometry)::text as lng,
  extensions.st_y(l.location::extensions.geometry)::text as lat, l.meeting_note
from public.activity_locations as l;
grant select on exact_points to authenticated;
select tests.act_as('vic');
select is_empty(
  $$
    select field.key, field.value
    from public.nearby_activities(38.7, -9.14, 50) as n
    cross join lateral jsonb_each_text(to_jsonb(n)) as field
    join exact_points as e on field.value in (e.lng, e.lat, e.meeting_note)
  $$,
  'DB-NEAR-07 no field holds an exact meeting point or its note'
);

-- DB-NEAR-08: the filters, alone, combined and cleared.

select is(pg_temp.found(v.filters), v.titles, format('DB-NEAR-08 %s', coalesce(v.filters::text, 'no filters')))
from (values
  ('{"date_from": "2027-01-12"}'::jsonb, 'Tapas crawl, Hostel quiz night'),
  ('{"date_to": "2027-01-11"}', 'Sunset walk in Alfama'),
  ('{"date_from": "2027-01-11", "date_to": "2027-01-12"}', 'Sunset walk in Alfama, Tapas crawl, Hostel quiz night'),
  ('{"categories": ["food", "chilled"]}', 'Tapas crawl, Hostel quiz night'),
  ('{"host_type": "hostel"}', 'Hostel quiz night'),
  ('{"host_type": "traveller"}', 'Sunset walk in Alfama, Tapas crawl'),
  ('{"date_from": "2027-01-12", "date_to": "2027-01-12", "categories": ["food", "outdoors"], "host_type": "traveller"}',
   'Tapas crawl'),
  ('{"categories": ["day_trips"]}', null),
  ('{"date_from": null, "categories": null, "host_type": null}',
   'Sunset walk in Alfama, Tapas crawl, Hostel quiz night'),
  (null, 'Sunset walk in Alfama, Tapas crawl, Hostel quiz night')
) as v (filters, titles);

-- 09:00 on 13 January in Auckland, which is still 12 January in UTC.
select tests.stop_acting();
select pg_temp.add_activity(
  'Harbour breakfast', 'SRID=4326;POINT(174.76 -36.84)', '2027-01-12 20:00:00+00', 'Pacific/Auckland');
select tests.act_as('vic');
select is(
  pg_temp.found('{"date_from": "2027-01-13", "date_to": "2027-01-13"}', lat => -36.84, lng => 174.76),
  'Harbour breakfast',
  'DB-NEAR-08 a date is the one where the activity is'
);

-- DB-NEAR-09: 120 results in pages of 50. They start in threes, so a page
-- can end between two that start together.

select tests.stop_acting();
select pg_temp.add_activity(
  'Result ' || n, 'SRID=4326;POINT(-3.7 40.4)', '2027-01-20 10:00:00+00'::timestamptz + (n / 3) * interval '1 hour')
from generate_series(1, 120) as n;
create temporary table results (page integer, id uuid, title text, starts_at timestamptz);
grant select, insert on results to authenticated;

-- Reads the page after the last result so far, as page `number`.
create function pg_temp.read_page(number integer) returns void
  language sql
as $$
  insert into results
  select read_page.number, n.id, n.title, n.starts_at
  from public.nearby_activities(
    40.4, -3.7, 5, null,
    (select jsonb_build_object('starts_at', r.starts_at, 'id', r.id)
     from results as r order by r.starts_at desc, r.id desc limit 1),
    50
  ) as n;
$$;
grant execute on function pg_temp.read_page(integer) to authenticated;

select tests.act_as('vic');
select pg_temp.read_page(1);
select tests.stop_acting();
select pg_temp.add_activity('Made between pages', 'SRID=4326;POINT(-3.7 40.4)', '2027-01-19 10:00:00+00');
select tests.act_as('vic');
select pg_temp.read_page(2);
select pg_temp.read_page(3);
select results_eq(
  'select page, count(*) from results group by page order by page',
  'values (1, 50::bigint), (2, 50::bigint), (3, 20::bigint)',
  'DB-NEAR-09 three pages, the last with what''s left'
);
select bag_eq(
  'select title from results',
  $$ select 'Result ' || n from generate_series(1, 120) as n $$,
  'DB-NEAR-09 each result once, with none missing, though an activity was made between the pages'
);

-- DB-NEAR-10: the page size.

select is(
  pg_temp.answer(page_size => v.page_size), v.answer,
  format('DB-NEAR-10 a page size of %s: %s', coalesce(v.page_size::text, 'null'), v.answer)
)
from (values
  (0, 'INVALID_INPUT {"page_size": "invalid"}'),
  (51, 'INVALID_INPUT {"page_size": "invalid"}'),
  (null, 'INVALID_INPUT {"page_size": "invalid"}'),
  (1, 'accepted'),
  (50, 'accepted')
) as v (page_size, answer);

-- DB-NEAR-12: across the 180th meridian.

select tests.stop_acting();
select pg_temp.add_activity('Taveuni snorkel', 'SRID=4326;POINT(179.99 -16.8)');
select tests.act_as('vic');
select results_eq(
  $$ select n.title, n.distance_m < 2200 from public.nearby_activities(-16.8, -179.99, 5) as n $$,
  $$ values ('Taveuni snorkel', true) $$,
  'DB-NEAR-12 a search just east of the 180th meridian finds an activity just west of it'
);

-- DB-NEAR-13: with 10,000 activities, the search goes through the index on the public points. The
-- counters are this transaction's own.

select tests.stop_acting();
select pg_temp.add_activity(
  'Crowd', extensions.st_setsrid(extensions.st_makepoint(10 + (n % 100) * 0.05, 45 + (n / 100) * 0.05), 4326))
from generate_series(1, 10000) as n;
analyze public.activities;
create temporary table scans_before as
select pg_stat_get_xact_numscans('public.activities_approx_location_idx'::regclass) as by_place,
  pg_stat_get_xact_numscans('public.activities'::regclass) as whole_table;
select tests.act_as('vic');
select isnt(pg_temp.found(lat => 47, lng => 12, radius_km => 10), null, 'DB-NEAR-13 a 10 km search finds some of 10,000');
select tests.stop_acting();
select results_eq(
  $$
    select pg_stat_get_xact_numscans('public.activities_approx_location_idx'::regclass) - s.by_place,
      pg_stat_get_xact_numscans('public.activities'::regclass) - s.whole_table
    from scans_before as s
  $$,
  $$ values (1::bigint, 0::bigint) $$,
  'DB-NEAR-13 it scans the GiST index once, and never the whole table'
);

-- DB-NEAR-14: filters and cursors that aren't what a search takes.

select tests.act_as('vic');
select is(
  pg_temp.answer(filters => v.filters), format('INVALID_INPUT {"%s": "invalid"}', v.field),
  format('DB-NEAR-14 the filters %s', v.filters)
)
from (values
  ('["food"]'::jsonb, 'filters'),
  ('{"category": "food"}', 'filters'),
  ('{"date_from": "tomorrow"}', 'date_from'),
  ('{"date_to": "2027-02-30"}', 'date_to'),
  ('{"categories": "food"}', 'categories'),
  ('{"categories": ["food", "karaoke"]}', 'categories'),
  ('{"host_type": "admin"}', 'host_type')
) as v (filters, field);
select is(
  pg_temp.answer(cursor => v.cursor), 'INVALID_INPUT {"cursor": "invalid"}', format('DB-NEAR-14 the cursor %s', v.cursor)
)
from (values
  ('"next"'::jsonb),
  ('{"id": "00000000-0000-4000-8000-000000000001"}'),
  ('{"starts_at": "2027-01-12T18:00:00Z", "id": "last"}')
) as v (cursor);

-- DB-NEAR-15: only someone active who has onboarded finds anything.

select tests.act_as('nova');
select is(pg_temp.found(), null, 'DB-NEAR-15 nova, who hasn''t onboarded, finds nothing');
select tests.act_as('sam');
select is(pg_temp.found(), null, 'DB-NEAR-15 sam, who is suspended, finds nothing');
select tests.act_as('anon');
select throws_ok(
  'select * from public.nearby_activities(38.7114, -9.13, 5)', '42501', null, 'DB-NEAR-15 anon can''t search'
);
select tests.stop_acting();

select * from finish();
rollback;
