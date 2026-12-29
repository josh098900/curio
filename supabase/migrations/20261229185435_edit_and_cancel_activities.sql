-- Editing and cancelling an activity (T35): update_activity() and cancel_activity(), for its host or
-- its hostel's staff, and what the people going are told on its page and in their plans.

-- An activity's fields, checked in order, stopping at the first that's wrong. details holds every field
-- by create_activity's names, with meeting_point and meeting_note among them. Gives the problem, as
-- INVALID_INPUT's details, or null with the times and the exact point as read. For a change to an
-- activity, saved is the activity as it stands: a start left as it was isn't held to its limits again,
-- or nothing could be changed in the last 15 minutes.
create function private.check_activity(
  details jsonb, saved public.activities,
  out problem jsonb, out starts timestamptz, out ends timestamptz, out exact extensions.geography
)
  language plpgsql stable
as $$
declare
  moment timestamptz := private.now();
  title_rule text := private.text_rule(details -> 'title', 3, 80, true);
  description_rule text := private.text_rule(details -> 'description', 0, 1000, false);
  area_rule text := private.text_rule(details -> 'area_label', 2, 60, false);
  note_rule text := private.text_rule(details -> 'meeting_note', 0, 200, false);
  point jsonb := details -> 'meeting_point';
begin
  -- Each branch runs only once those before it have passed, so a cast never meets the wrong type.
  -- A field left out, null or empty is required.
  if title_rule is not null then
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
  if problem is not null then
    return;
  end if;

  -- The times are read in the activity's time zone, so only once it's known to be valid. One left as it
  -- was is the same moment in a new zone, where its UTC offset wouldn't fit.
  starts := case when details -> 'starts_at' = pg_catalog.to_jsonb(saved.starts_at) then saved.starts_at
    else private.to_instant(details -> 'starts_at', details ->> 'timezone') end;
  ends := case when details -> 'ends_at' = pg_catalog.to_jsonb(saved.ends_at) then saved.ends_at
    else private.to_instant(details -> 'ends_at', details ->> 'timezone') end;

  if coalesce(details ->> 'starts_at', '') = '' then
    problem := '{"starts_at": "required"}';
  -- From 15 minutes to 60 days ahead, counted in hours so the session's time zone can't move it.
  elsif starts is null or (
    starts is distinct from saved.starts_at
    and (starts < moment + interval '15 minutes' or starts > moment + interval '1440 hours')
  ) then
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
  elsif coalesce(pg_catalog.jsonb_typeof(point), 'null') = 'null' then
    problem := '{"meeting_point": "required"}';
  -- A number too small or too large for a double, such as 1e-400, isn't a coordinate.
  elsif pg_catalog.jsonb_typeof(point -> 'lat') is distinct from 'number'
    or pg_catalog.jsonb_typeof(point -> 'lng') is distinct from 'number'
    or not pg_catalog.pg_input_is_valid(point ->> 'lat', 'float8')
    or not pg_catalog.pg_input_is_valid(point ->> 'lng', 'float8') then
    problem := '{"meeting_point": "invalid"}';
  elsif (point ->> 'lat')::float8 not between -90 and 90 or (point ->> 'lng')::float8 not between -180 and 180 then
    problem := '{"meeting_point": "invalid"}';
  elsif note_rule is not null then
    problem := pg_catalog.jsonb_build_object('meeting_note', note_rule);
  else
    exact := extensions.st_setsrid(
      extensions.st_makepoint((point ->> 'lng')::float8, (point ->> 'lat')::float8), 4326
    )::extensions.geography;
  end if;
end;
$$;

-- As before, with its fields checked by check_activity().
create or replace function public.create_activity(
  id uuid, details jsonb, meeting_point jsonb, meeting_note text, hostel_id uuid
) returns public.activities
  language plpgsql security definer
  set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  profile public.profiles;
  activity public.activities;
  checked record;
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

  if create_activity.id is null then
    perform private.raise_error('INVALID_INPUT', '{"id": "required"}');
  end if;
  select * into checked from private.check_activity(
    details || pg_catalog.jsonb_build_object('meeting_point', create_activity.meeting_point,
                                             'meeting_note', create_activity.meeting_note),
    null
  );
  if checked.problem is not null then
    perform private.raise_error('INVALID_INPUT', checked.problem);
  end if;

  if create_activity.hostel_id is not null and not exists (
    select 1
    from public.hostel_staff as s
    join public.hostels as h on h.id = s.hostel_id
    where s.hostel_id = create_activity.hostel_id and s.user_id = caller and h.status = 'approved'
  ) then
    perform private.raise_error('NOT_ALLOWED');
  end if;

  insert into public.activities (id, host_id, hostel_id, title, description, category, starts_at, ends_at,
                                 timezone, area_label, approx_location, max_participants)
  values (
    create_activity.id, caller, create_activity.hostel_id, private.stored_text(details ->> 'title'),
    nullif(private.stored_text(details ->> 'description'), ''),
    (details ->> 'category')::public.activity_category, checked.starts, checked.ends, details ->> 'timezone',
    private.stored_text(details ->> 'area_label'), private.snap_to_grid(checked.exact),
    (details -> 'max_participants')::numeric::integer
  )
  returning * into activity;

  insert into public.activity_locations (activity_id, location, meeting_note)
  values (activity.id, checked.exact, nullif(private.stored_text(create_activity.meeting_note), ''));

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

-- The activity, for its host or its hostel's staff to change, locked until the call ends. Joins take the
-- same lock, so what's checked after this can't change underneath (NFR-REL-01).
create function private.lock_to_manage(activity_id uuid) returns public.activities
  language plpgsql
as $$
declare
  caller uuid := (select auth.uid());
  activity public.activities;
begin
  select * into activity from public.activities as a where a.id = lock_to_manage.activity_id for no key update;
  if not found or not private.can_see_host(activity.host_id) then
    perform private.raise_error('NOT_FOUND');
  end if;
  if activity.host_id <> caller and not exists (
    select 1 from public.hostel_staff as s where s.hostel_id = activity.hostel_id and s.user_id = caller
  ) then
    perform private.raise_error('NOT_ALLOWED');
  end if;
  return activity;
end;
$$;

-- Writes an event for each person going, to tell them something about an activity. Someone suspended
-- keeps their place but is told nothing.
create function private.tell_people_going(event text, activity_id uuid) returns void
  language sql
begin atomic
  insert into private.outbox_events (type, payload)
  select event, pg_catalog.jsonb_build_object('activity_id', p.activity_id, 'user_id', p.user_id)
  from public.activity_participants as p
  join public.profiles as person on person.id = p.user_id
  where p.activity_id = tell_people_going.activity_id and p.status = 'joined' and person.account_status = 'active';
end;

-- Changes an activity that hasn't started (FR-ACT-09). changes holds only the fields to change, by
-- create_activity's names, with meeting_point and meeting_note among them. Checks, in order, stopping at
-- the first that fails: an activity the caller can see; its host or its hostel's staff; not cancelled or
-- started; valid fields; and places for everyone already going. The people going are told only when the
-- time or the meeting point moves, so sending the same changes again tells nobody.
create function public.update_activity(activity_id uuid, changes jsonb) returns void
  language plpgsql security definer
  set search_path = ''
as $$
declare
  activity public.activities := private.lock_to_manage(update_activity.activity_id);
  place public.activity_locations;
  details jsonb;
  checked record;
  time_moved boolean;
  failed_table text;
  failed_constraint text;
  failed_column text;
begin
  if activity.cancelled_at is not null or activity.starts_at <= private.now() then
    perform private.raise_error('CLOSED');
  end if;

  select * into place from public.activity_locations as l where l.activity_id = activity.id;
  details := pg_catalog.jsonb_build_object(
    'title', activity.title, 'description', activity.description, 'category', activity.category,
    'timezone', activity.timezone, 'starts_at', activity.starts_at, 'ends_at', activity.ends_at,
    'area_label', activity.area_label, 'max_participants', activity.max_participants,
    'meeting_point', pg_catalog.jsonb_build_object(
      'lat', extensions.st_y(place.location::extensions.geometry),
      'lng', extensions.st_x(place.location::extensions.geometry)),
    'meeting_note', place.meeting_note
  ) || changes;
  select * into checked from private.check_activity(details, activity);
  if checked.problem is not null then
    perform private.raise_error('INVALID_INPUT', checked.problem);
  end if;
  if (details -> 'max_participants')::numeric < (
    select s.joined_count from public.activity_status as s where s.activity_id = activity.id
  ) then
    perform private.raise_error('INVALID_INPUT', '{"max_participants": "invalid"}');
  end if;

  time_moved := checked.starts <> activity.starts_at or checked.ends <> activity.ends_at;
  update public.activities as a
  set title = private.stored_text(details ->> 'title'),
    description = nullif(private.stored_text(details ->> 'description'), ''),
    category = (details ->> 'category')::public.activity_category,
    starts_at = checked.starts,
    ends_at = checked.ends,
    timezone = details ->> 'timezone',
    area_label = private.stored_text(details ->> 'area_label'),
    approx_location = private.snap_to_grid(checked.exact),
    max_participants = (details -> 'max_participants')::numeric::integer,
    time_changed_at = case when time_moved then private.now() else a.time_changed_at end
  where a.id = activity.id;
  update public.activity_locations as l
  set location = checked.exact, meeting_note = nullif(private.stored_text(details ->> 'meeting_note'), '')
  where l.activity_id = activity.id;

  if time_moved or not (checked.exact operator(extensions.=) place.location) then
    perform private.tell_people_going('activity_changed', activity.id);
  end if;
exception
  when check_violation or not_null_violation then
    get stacked diagnostics
      failed_table = table_name, failed_constraint = constraint_name, failed_column = column_name;
    perform private.raise_constraint_error(failed_table, failed_constraint, failed_column);
end;
$$;

-- Cancels an activity, which can't be undone, and tells the people going (FR-ACT-09). Checks, in order:
-- an activity the caller can see; its host or its hostel's staff; not finished; and a valid reason, if
-- there is one. One already cancelled succeeds, whatever the reason, and changes nothing.
create function public.cancel_activity(activity_id uuid, reason text) returns void
  language plpgsql security definer
  set search_path = ''
as $$
declare
  activity public.activities := private.lock_to_manage(cancel_activity.activity_id);
  reason_rule text := private.text_rule(pg_catalog.to_jsonb(cancel_activity.reason), 0, 300, false);
  failed_table text;
  failed_constraint text;
  failed_column text;
begin
  if activity.cancelled_at is not null then
    return;
  end if;
  if activity.ends_at <= private.now() then
    perform private.raise_error('CLOSED');
  end if;
  if reason_rule is not null then
    perform private.raise_error('INVALID_INPUT', pg_catalog.jsonb_build_object('reason', reason_rule));
  end if;

  update public.activities as a
  set cancelled_at = private.now(), cancel_reason = nullif(private.stored_text(cancel_activity.reason), '')
  where a.id = activity.id;

  delete from private.outbox_events as e
  where e.type = 'reminder_due' and e.status = 'pending' and e.payload ->> 'activity_id' = activity.id::text;
  perform private.tell_people_going('activity_cancelled', activity.id);
exception
  when check_violation or not_null_violation then
    get stacked diagnostics
      failed_table = table_name, failed_constraint = constraint_name, failed_column = column_name;
    perform private.raise_constraint_error(failed_table, failed_constraint, failed_column);
end;
$$;

grant execute on function public.update_activity(uuid, jsonb), public.cancel_activity(uuid, text) to authenticated;

-- Why an activity was cancelled, for its host and everyone with a place, someone whose verification was
-- revoked included; null for anyone else. Clients can't read the column, so activity_details() asks this.
create function private.cancel_reason(activity_id uuid) returns text
  language sql stable security definer
  set search_path = ''
begin atomic
  select a.cancel_reason
  from public.activities as a
  where a.id = cancel_reason.activity_id and (
    a.host_id = (select auth.uid())
    or exists (
      select 1 from public.activity_participants as own
      where own.activity_id = a.id and own.user_id = (select auth.uid()) and own.status = 'joined'
    )
  );
end;

grant execute on function private.cancel_reason(uuid) to authenticated;

-- As before, and whether the time has changed since the caller joined, and why it was cancelled. Made
-- again, since a function's columns can't be changed.
drop function public.activity_details(uuid);
create function public.activity_details(activity_id uuid)
  returns table (
    id uuid, title text, description text, category public.activity_category, starts_at timestamptz,
    ends_at timestamptz, timezone text, area_label text, approx_lat double precision, approx_lng double precision,
    host_id uuid, host_name text, host_avatar_path text, host_verified boolean, hostel_id uuid, hostel_name text,
    status text, joined_count integer, spaces_left integer, age_bands jsonb, has_joined boolean,
    exact_lat double precision, exact_lng double precision, meeting_note text, going jsonb,
    time_changed boolean, cancel_reason text
  )
  language sql stable
begin atomic
  select a.id, a.title, a.description, a.category, a.starts_at, a.ends_at, a.timezone, a.area_label,
    extensions.st_y(a.approx_location::extensions.geometry), extensions.st_x(a.approx_location::extensions.geometry),
    summary.*,
    extensions.st_y(exact.location::extensions.geometry), extensions.st_x(exact.location::extensions.geometry),
    exact.meeting_note,
    -- Only for them: anyone else who has joined can read their own row, which isn't the whole list.
    case when a.host_id = (select auth.uid()) or private.is_participant(a.id) then (
      select coalesce(
        pg_catalog.jsonb_agg(
          pg_catalog.jsonb_build_object('id', p.user_id, 'name', person.display_name, 'avatar_path', person.avatar_path)
          order by p.joined_at, p.user_id
        ),
        '[]'
      )
      from public.activity_participants as p
      left join public.profiles as person on person.id = p.user_id
      where p.activity_id = a.id and p.status = 'joined'
    ) end,
    exists (
      select 1 from public.activity_participants as own
      where own.activity_id = a.id and own.user_id = (select auth.uid()) and own.status = 'joined'
        and own.joined_at < a.time_changed_at
    ),
    private.cancel_reason(a.id)
  -- The summary comes first in a left join, so it's always asked: it raises NOT_FOUND for an activity
  -- the caller can't see, where the policy alone would give no rows.
  from public.activity_public_summary(activity_details.activity_id) as summary
  left join public.activities as a on a.id = activity_details.activity_id
  left join public.activity_locations as exact on exact.activity_id = a.id;
end;

-- As before, and whether the time has changed since the caller joined.
drop function public.my_plans();
create function public.my_plans()
  returns table (
    id uuid, title text, category public.activity_category, starts_at timestamptz, ends_at timestamptz,
    timezone text, area_label text, host_name text, hostel_name text, status text, joined_count integer,
    hosting boolean, time_changed boolean
  )
  language sql stable
begin atomic
  select a.id, a.title, a.category, a.starts_at, a.ends_at, a.timezone, a.area_label,
    summary.host_name, summary.hostel_name, summary.status, summary.joined_count,
    a.host_id = (select auth.uid()),
    exists (
      select 1 from public.activity_participants as own
      where own.activity_id = a.id and own.user_id = (select auth.uid()) and own.status = 'joined'
        and own.joined_at < a.time_changed_at
    )
  from public.activities as a
  cross join lateral public.activity_public_summary(a.id) as summary
  -- By id, from each table's own index, so nobody else's activities are looked at.
  where a.id in (
    select hosted.id from public.activities as hosted where hosted.host_id = (select auth.uid())
    union all
    select p.activity_id from public.activity_participants as p
    where p.user_id = (select auth.uid()) and p.status = 'joined'
  )
  order by a.starts_at, a.id;
end;

grant execute on function public.activity_details(uuid), public.my_plans() to authenticated;
