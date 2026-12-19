-- Creating an activity (T25): create_activity(), with the grid that gives each activity its public
-- point, and the host's reads of their own activities and exact meeting points. No client role can
-- write either table, so create_activity is the only way in (DB-RLS-10).

-- The public point for an exact one: the middle of the grid cell it falls in, so cells are about
-- 1.1 km across (NFR-PRI-01). Never randomly offset: the same exact point always gives the same
-- public point, so averaging several activities' points at one place can't uncover it.
-- Rows are 0.01 degrees of latitude. Each row is cut into a whole number of equal cells around the
-- globe, as many as fit at 0.01 degrees of longitude scaled by the row's middle latitude, so a cell
-- is about as wide as it is tall at any latitude rather than narrowing towards the poles; even the
-- top row has three. A point's row and cell are rounded down, the same rule either side of zero.
-- The sums are in floating point, so a point written exactly on an edge, such as 38.71, can land
-- in the row or cell below it; packages/contracts' snapToGrid() does the same sums in the same
-- order and lands in the same place. 90 north falls in the top row and 180 east in each row's last
-- cell. The grid points in supabase/tests/create_activity.test.sql hold the two to the same
-- answers.
create function private.snap_to_grid(exact extensions.geography) returns extensions.geography
  language sql immutable
begin atomic
  select extensions.st_setsrid(
      extensions.st_makepoint((c.cell + 0.5) * 360 / r.cells - 180, (p.row_index + 0.5) / 100),
      4326
    )::extensions.geography
  from (
    select extensions.st_x(snap_to_grid.exact::extensions.geometry) as lng,
      least(pg_catalog.floor(extensions.st_y(snap_to_grid.exact::extensions.geometry) * 100), 8999) as row_index
  ) as p
  cross join lateral (
    select pg_catalog.floor(36000 * pg_catalog.cos((p.row_index + 0.5) / 100 * (pg_catalog.pi() / 180))) as cells
  ) as r
  cross join lateral (
    select least(pg_catalog.floor((p.lng + 180) * r.cells / 360), r.cells - 1) as cell
  ) as c;
end;

-- What's wrong with a text field sent as JSON, as INVALID_INPUT's rule id, or null when nothing
-- is: invalid when it isn't a string; then required, too_short, too_long, and hidden_characters
-- where the field refuses them. Each measures the text as it would be stored, as
-- packages/contracts' checkText() does, so both judge the same value. A field with no minimum may
-- be left out or empty, which is stored as none.
create function private.text_rule(value jsonb, min_length integer, max_length integer, refuse_hidden boolean)
  returns text
  language sql immutable
begin atomic
  select case
    when pg_catalog.jsonb_typeof(value) not in ('string', 'null') then 'invalid'
    when min_length > 0 and coalesce(private.trimmed_length(private.stored_text(value #>> '{}')), 0) = 0
      then 'required'
    when private.trimmed_length(private.stored_text(value #>> '{}')) < min_length then 'too_short'
    when private.trimmed_length(private.stored_text(value #>> '{}')) > max_length then 'too_long'
    when refuse_hidden and not private.has_no_hidden_characters(private.stored_text(value #>> '{}'))
      then 'hidden_characters'
  end;
end;

-- An activity's time, written in ISO 8601 as the local time in its time zone with that zone's UTC
-- offset then, such as 2027-10-31T01:30:00+01:00 in Europe/London; null for anything else. A
-- local time the clocks skip has no offset that fits, so it's refused; one the clocks repeat fits
-- either of its two. Only this form is read: Postgres would also read words such as 'tomorrow', or
-- a time with no offset in the session's time zone. The zone must be one is_time_zone() accepts.
create function private.to_instant(value jsonb, zone text) returns timestamptz
  language plpgsql stable
as $$
declare
  written text := value #>> '{}';
  instant timestamptz;
begin
  if pg_catalog.jsonb_typeof(value) is distinct from 'string'
    or written !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}[T ][0-9]{2}:[0-9]{2}(:[0-9]{2}(\.[0-9]{1,6})?)?(Z|[+-][0-9]{2}(:?[0-9]{2})?)$'
    or not pg_catalog.pg_input_is_valid(written, 'timestamptz')
  then
    return null;
  end if;
  instant := written::timestamptz;
  -- The zone's clock at that instant reads the local time written.
  if (instant at time zone zone)
    <> pg_catalog.regexp_replace(written, '(Z|[+-][0-9]{2}(:?[0-9]{2})?)$', '')::timestamp then
    return null;
  end if;
  return instant;
end;
$$;

-- create_activity checks the time zone itself, and nothing else writes activities. A CHECK that
-- reads the server's list of zones could start refusing stored rows if that list changed.
alter table public.activities drop constraint activities_timezone_check;

-- A new activity, its exact meeting point and its public point, written together (FR-ACT-01).
--   id: the activity's id, which the client generates once per form, so a retry of a call whose
--     answer was lost gives back the activity it made instead of making a second one.
--   details: {title, description, category, timezone, starts_at, ends_at, area_label,
--     max_participants}, with starts_at and ends_at written as to_instant() reads them.
--   meeting_point: {lat, lng}, the host's pin.
--   meeting_note, hostel_id: optional.
-- Checks, in order, stopping at the first that fails: the rate limit; not suspended; verified and
-- over 18; valid fields, naming the first that fails; and a hostel event only from staff of an
-- approved hostel. A retry by the same host, while their account is active, returns the activity
-- first, before the rate limit, so it uses nothing. An id that's already someone else's activity
-- is refused once every check has passed, so the answer says nothing about the id to anyone the
-- checks would refuse anyway.
create function public.create_activity(
  id uuid, details jsonb, meeting_point jsonb, meeting_note text, hostel_id uuid
) returns public.activities
  language plpgsql security definer
  set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  moment timestamptz := private.now();
  profile public.profiles;
  activity public.activities;
  problem jsonb;
  title_rule text := private.text_rule(details -> 'title', 3, 80, true);
  description_rule text := private.text_rule(details -> 'description', 0, 1000, false);
  area_rule text := private.text_rule(details -> 'area_label', 2, 60, false);
  note_rule text := private.text_rule(pg_catalog.to_jsonb(create_activity.meeting_note), 0, 200, false);
  starts timestamptz;
  ends timestamptz;
  exact extensions.geography;
  failed_table text;
  failed_constraint text;
  failed_column text;
begin
  select a.* into activity
  from public.activities as a
  join public.profiles as p on p.id = a.host_id
  where a.id = create_activity.id and a.host_id = caller and p.account_status = 'active';
  if found then
    return activity;
  end if;

  perform private.consume_rate_limit(caller, 'create');

  -- Shared, so a suspension or revocation landing now waits for this call or is seen by it, and a
  -- suspension that cancels the person's activities finds this one.
  select * into profile from public.profiles as p where p.id = caller for share;
  -- No profile, or an account being deleted, whose token can outlive it by a few minutes.
  if not found or profile.account_status = 'deleted' then
    perform private.raise_error('NOT_ALLOWED');
  end if;
  if profile.account_status = 'suspended' then
    perform private.raise_error('SUSPENDED');
  end if;
  if profile.verification_status <> 'verified' or not profile.is_over_18 then
    perform private.raise_error('NOT_VERIFIED');
  end if;

  -- Each branch runs only once those before it have passed, so a cast never meets the wrong type.
  -- A field left out, null or empty is required.
  if create_activity.id is null then
    problem := '{"id": "required"}';
  elsif title_rule is not null then
    problem := pg_catalog.jsonb_build_object('title', title_rule);
  elsif description_rule is not null then
    problem := pg_catalog.jsonb_build_object('description', description_rule);
  elsif coalesce(details ->> 'category', '') = '' then
    problem := '{"category": "required"}';
  elsif pg_catalog.jsonb_typeof(details -> 'category') <> 'string'
    or (details ->> 'category') <> all (pg_catalog.enum_range(null::public.activity_category)::text[]) then
    problem := '{"category": "invalid"}';
  elsif coalesce(details ->> 'timezone', '') = '' then
    problem := '{"timezone": "required"}';
  elsif pg_catalog.jsonb_typeof(details -> 'timezone') <> 'string'
    or not private.is_time_zone(details ->> 'timezone') then
    problem := '{"timezone": "invalid"}';
  end if;

  -- The times are read in the activity's time zone, so only once it's known to be valid.
  if problem is null then
    starts := private.to_instant(details -> 'starts_at', details ->> 'timezone');
    ends := private.to_instant(details -> 'ends_at', details ->> 'timezone');
    if coalesce(details ->> 'starts_at', '') = '' then
      problem := '{"starts_at": "required"}';
    -- From 15 minutes to 60 days ahead, counted in hours so the session's time zone can't move it.
    elsif starts is null or starts < moment + interval '15 minutes' or starts > moment + interval '1440 hours' then
      problem := '{"starts_at": "invalid"}';
    elsif coalesce(details ->> 'ends_at', '') = '' then
      problem := '{"ends_at": "required"}';
    elsif ends is null or ends <= starts or ends > starts + interval '12 hours' then
      problem := '{"ends_at": "invalid"}';
    elsif area_rule is not null then
      problem := pg_catalog.jsonb_build_object('area_label', area_rule);
    elsif coalesce(pg_catalog.jsonb_typeof(details -> 'max_participants'), 'null') = 'null' then
      problem := '{"max_participants": "required"}';
    elsif pg_catalog.jsonb_typeof(details -> 'max_participants') <> 'number' then
      problem := '{"max_participants": "invalid"}';
    elsif (details -> 'max_participants')::numeric not between 1 and 20
      or (details -> 'max_participants')::numeric <> pg_catalog.trunc((details -> 'max_participants')::numeric) then
      problem := '{"max_participants": "invalid"}';
    elsif coalesce(pg_catalog.jsonb_typeof(create_activity.meeting_point), 'null') = 'null' then
      problem := '{"meeting_point": "required"}';
    -- A number too small or too large for a double, such as 1e-400, isn't a coordinate.
    elsif pg_catalog.jsonb_typeof(create_activity.meeting_point -> 'lat') is distinct from 'number'
      or pg_catalog.jsonb_typeof(create_activity.meeting_point -> 'lng') is distinct from 'number'
      or not pg_catalog.pg_input_is_valid(create_activity.meeting_point ->> 'lat', 'float8')
      or not pg_catalog.pg_input_is_valid(create_activity.meeting_point ->> 'lng', 'float8') then
      problem := '{"meeting_point": "invalid"}';
    elsif (create_activity.meeting_point ->> 'lat')::float8 not between -90 and 90
      or (create_activity.meeting_point ->> 'lng')::float8 not between -180 and 180 then
      problem := '{"meeting_point": "invalid"}';
    elsif note_rule is not null then
      problem := pg_catalog.jsonb_build_object('meeting_note', note_rule);
    end if;
  end if;
  if problem is not null then
    perform private.raise_error('INVALID_INPUT', problem);
  end if;

  if create_activity.hostel_id is not null and not exists (
    select 1
    from public.hostel_staff as s
    join public.hostels as h on h.id = s.hostel_id
    where s.hostel_id = create_activity.hostel_id and s.user_id = caller and h.status = 'approved'
  ) then
    perform private.raise_error('NOT_ALLOWED');
  end if;

  exact := extensions.st_setsrid(
    extensions.st_makepoint(
      (create_activity.meeting_point ->> 'lng')::float8, (create_activity.meeting_point ->> 'lat')::float8),
    4326
  )::extensions.geography;

  insert into public.activities (id, host_id, hostel_id, title, description, category, starts_at, ends_at,
                                 timezone, area_label, approx_location, max_participants)
  values (
    create_activity.id, caller, create_activity.hostel_id, private.stored_text(details ->> 'title'),
    nullif(private.stored_text(details ->> 'description'), ''),
    (details ->> 'category')::public.activity_category, starts, ends, details ->> 'timezone',
    private.stored_text(details ->> 'area_label'), private.snap_to_grid(exact),
    (details -> 'max_participants')::numeric::integer
  )
  returning * into activity;

  insert into public.activity_locations (activity_id, location, meeting_note)
  values (activity.id, exact, nullif(private.stored_text(create_activity.meeting_note), ''));

  return activity;
exception
  -- The id is taken. Everything above is undone, the token included. A call from the same host
  -- that raced this one and committed first made it: that's a retry, so its activity comes back.
  when unique_violation then
    select * into activity
    from public.activities as a
    where a.id = create_activity.id and a.host_id = caller;
    if found then
      return activity;
    end if;
    perform private.raise_error('NOT_ALLOWED');
  when check_violation or not_null_violation then
    get stacked diagnostics
      failed_table = table_name, failed_constraint = constraint_name, failed_column = column_name;
    perform private.raise_constraint_error(failed_table, failed_constraint, failed_column);
end;
$$;

grant execute on function public.create_activity(uuid, jsonb, jsonb, text, uuid) to authenticated;

-- A host reads their own activities and their exact meeting points while their account is active.
-- Everyone else's reads arrive with the features that need them. Both look rows up by keys that are
-- already indexed: activities.host_id, and the primary keys.
create policy activities_host_select on public.activities
  for select to authenticated
  using (host_id = (select auth.uid()) and (select private.is_active()));

create policy activity_locations_host_select on public.activity_locations
  for select to authenticated
  using (
    (select private.is_active()) and exists (
      select 1
      from public.activities as a
      where a.id = activity_locations.activity_id and a.host_id = (select auth.uid())
    )
  );

grant select on public.activities, public.activity_locations to authenticated;
