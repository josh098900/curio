-- Finding activities (T28): who can read them, activity_public_summary(), which gives what everyone
-- may know about one before joining, and nearby_activities(), the search behind Discover. Exact
-- meeting points stay in activity_locations, which none of this reads (NFR-PRI-01).

-- Whether the caller may see what a host runs: the caller is active and has onboarded, the host is
-- active, and neither has blocked the other. Like the other policy helpers it reads the caller from
-- auth.uid(), and is passed only the host_id of a row, never a client's own parameter.
create function private.can_see_host(host_id uuid) returns boolean
  language sql stable security definer
  set search_path = ''
begin atomic
  select private.is_active() and private.has_onboarded() and not private.is_blocked(can_see_host.host_id)
    and exists (
      select 1 from public.profiles as h
      where h.id = can_see_host.host_id and h.account_status = 'active'
    );
end;

grant execute on function private.can_see_host(uuid) to authenticated;

-- Everyone's reads, a host's own among them, since anyone who can host has onboarded.
drop policy activities_host_select on public.activities;
create policy activities_select on public.activities
  for select to authenticated
  using (private.can_see_host(host_id));

-- Every column but cancel_reason, which is only for the host and the people going.
revoke select on public.activities from authenticated;
grant select (id, host_id, hostel_id, title, description, category, starts_at, ends_at, timezone, area_label,
              approx_location, max_participants, cancelled_at, time_changed_at, created_at)
  on public.activities to authenticated;

-- What everyone who can see an activity may know about it before joining (FR-ACT-04), with no names
-- but the host's and an approved hostel's. Security definer, to count participants the caller can't
-- read. One the caller can't see gives the same NOT_FOUND as one that doesn't exist.
create function public.activity_public_summary(activity_id uuid)
  returns table (
    host_id uuid, host_name text, host_avatar_path text, host_verified boolean, hostel_id uuid, hostel_name text,
    status text, joined_count integer, spaces_left integer, age_bands jsonb, has_joined boolean
  )
  language plpgsql stable security definer
  set search_path = ''
as $$
begin
  return query
  select host.id, host.display_name, host.avatar_path, host.verification_status = 'verified',
    hostel.id, hostel.name,
    current.status, current.joined_count, a.max_participants - current.joined_count,
    (
      select coalesce(pg_catalog.jsonb_object_agg(band.age_band, band.people), '{}')
      from (
        select person.age_band, count(*) as people
        from public.activity_participants as p
        join public.profiles as person on person.id = p.user_id
        -- Someone refused as under 18 after joining has no band.
        where p.activity_id = a.id and p.status = 'joined' and person.age_band is not null
        group by person.age_band
      ) as band
    ),
    private.is_participant(a.id)
  from public.activities as a
  join public.activity_status as current on current.activity_id = a.id
  join public.profiles as host on host.id = a.host_id
  left join public.hostels as hostel on hostel.id = a.hostel_id and hostel.status = 'approved'
  where a.id = activity_public_summary.activity_id and private.can_see_host(a.host_id);

  if not found then
    perform private.raise_error('NOT_FOUND');
  end if;
end;
$$;

grant execute on function public.activity_public_summary(uuid) to authenticated;

-- Whether text is a date written as 2027-01-10; null for null. Postgres alone would also read words
-- such as 'tomorrow'.
create function private.is_iso_date(value text) returns boolean
  language sql stable
begin atomic
  select value ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' and pg_catalog.pg_input_is_valid(value, 'date');
end;

-- Activities near a place that haven't started or been cancelled, soonest first, each with its
-- public summary (FR-ACT-02, FR-ACT-03). Distances are to the public point.
--   filters: any of {date_from, date_to, categories, host_type}; one left out or null matches
--     everything. Dates, such as 2027-01-10, are both included, and are the dates where the activity
--     is, as its card shows. categories is a list. host_type is hostel or traveller.
--   cursor: {starts_at, id} of the last activity on the page before, or null for the first page.
--     Following it can't repeat or miss one when others are made in between.
-- Clients call it with POST, never GET, so the place searched stays out of URLs and logs.
create function public.nearby_activities(
  lat double precision, lng double precision, radius_km double precision,
  filters jsonb default null, cursor jsonb default null, page_size integer default 20
)
  returns table (
    id uuid, title text, category public.activity_category, starts_at timestamptz, ends_at timestamptz,
    timezone text, area_label text, approx_lat double precision, approx_lng double precision, distance_m integer,
    host_id uuid, host_name text, host_avatar_path text, host_verified boolean, hostel_id uuid, hostel_name text,
    status text, joined_count integer, spaces_left integer, age_bands jsonb, has_joined boolean
  )
  language plpgsql stable security definer
  set search_path = ''
as $$
declare
  wanted_categories jsonb := nullif(filters -> 'categories', 'null');
  host_type text := filters ->> 'host_type';
  invalid_field text;
  place extensions.geography;
  date_from date;
  date_to date;
  last_start timestamptz;
  last_id uuid;
begin
  invalid_field := case
    when lat is null or lat not between -90 and 90 then 'lat'
    when lng is null or lng not between -180 and 180 then 'lng'
    when radius_km is null or radius_km not between 1 and 50 then 'radius_km'
    when page_size is null or page_size not between 1 and 50 then 'page_size'
    -- A filter it doesn't know is refused, so a misspelt one can't quietly match everything.
    when pg_catalog.jsonb_typeof(filters) <> 'object'
      or filters - array['date_from', 'date_to', 'categories', 'host_type'] <> '{}' then 'filters'
    when not private.is_iso_date(filters ->> 'date_from') then 'date_from'
    when not private.is_iso_date(filters ->> 'date_to') then 'date_to'
    when pg_catalog.jsonb_typeof(wanted_categories) <> 'array'
      or not wanted_categories <@ pg_catalog.to_jsonb(pg_catalog.enum_range(null::public.activity_category))
      then 'categories'
    when host_type not in ('hostel', 'traveller') then 'host_type'
    when cursor is not null
      and (pg_catalog.pg_input_is_valid(cursor ->> 'starts_at', 'timestamptz')
        and pg_catalog.pg_input_is_valid(cursor ->> 'id', 'uuid')) is not true then 'cursor'
  end;
  if invalid_field is not null then
    perform private.raise_error('INVALID_INPUT', pg_catalog.jsonb_build_object(invalid_field, 'invalid'));
  end if;

  place := extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography;
  date_from := filters ->> 'date_from';
  date_to := filters ->> 'date_to';
  last_start := cursor ->> 'starts_at';
  last_id := cursor ->> 'id';

  return query
  -- The page comes first, so only its activities are summarised.
  with page as (
    select a.*
    from public.activities as a
    join public.activity_status as current on current.activity_id = a.id
    where extensions.st_dwithin(a.approx_location, place, radius_km * 1000)
      and current.status in ('scheduled', 'full')
      and private.can_see_host(a.host_id)
      and (date_from is null or (a.starts_at at time zone a.timezone)::date >= date_from)
      and (date_to is null or (a.starts_at at time zone a.timezone)::date <= date_to)
      and (wanted_categories is null or wanted_categories ? a.category::text)
      and (host_type is null or host_type = case when a.hostel_id is null then 'traveller' else 'hostel' end)
      and (cursor is null or (a.starts_at, a.id) > (last_start, last_id))
    order by a.starts_at, a.id
    limit page_size
  )
  select page.id, page.title, page.category, page.starts_at, page.ends_at, page.timezone, page.area_label,
    extensions.st_y(page.approx_location::extensions.geometry),
    extensions.st_x(page.approx_location::extensions.geometry),
    pg_catalog.round(extensions.st_distance(page.approx_location, place))::integer,
    summary.*
  from page
  cross join lateral public.activity_public_summary(page.id) as summary
  order by page.starts_at, page.id;
end;
$$;

grant execute on function public.nearby_activities(
  double precision, double precision, double precision, jsonb, jsonb, integer
) to authenticated;
