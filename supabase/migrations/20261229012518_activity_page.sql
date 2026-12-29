-- The activity's page and Your plans (T34). Both functions run as the caller, so the policies on
-- activities, activity_locations, activity_participants and profiles decide what comes back.

-- Everything the activity's page shows: what everyone who can see it gets, and, for the host and the
-- people going, the exact meeting point, the host's note and who's going, oldest first. A name is null
-- for someone whose profile the caller can't see, as when they've been suspended.
create function public.activity_details(activity_id uuid)
  returns table (
    id uuid, title text, description text, category public.activity_category, starts_at timestamptz,
    ends_at timestamptz, timezone text, area_label text, approx_lat double precision, approx_lng double precision,
    host_id uuid, host_name text, host_avatar_path text, host_verified boolean, hostel_id uuid, hostel_name text,
    status text, joined_count integer, spaces_left integer, age_bands jsonb, has_joined boolean,
    exact_lat double precision, exact_lng double precision, meeting_note text, going jsonb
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
    ) end
  -- The summary comes first in a left join, so it's always asked: it raises NOT_FOUND for an activity
  -- the caller can't see, where the policy alone would give no rows.
  from public.activity_public_summary(activity_details.activity_id) as summary
  left join public.activities as a on a.id = activity_details.activity_id
  left join public.activity_locations as exact on exact.activity_id = a.id;
end;

-- The activities the caller hosts or is going to, soonest first (FR-ACT-07).
create function public.my_plans()
  returns table (
    id uuid, title text, category public.activity_category, starts_at timestamptz, ends_at timestamptz,
    timezone text, area_label text, host_name text, hostel_name text, status text, joined_count integer,
    hosting boolean
  )
  language sql stable
begin atomic
  select a.id, a.title, a.category, a.starts_at, a.ends_at, a.timezone, a.area_label,
    summary.host_name, summary.hostel_name, summary.status, summary.joined_count,
    a.host_id = (select auth.uid())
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
