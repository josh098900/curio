-- Joining and leaving (T33): what joining lets someone read, then join_activity() and
-- leave_activity(), the only ways a client changes who's going.

-- The caller has joined the activity, hasn't left or been removed, and is active and verified.
-- Someone suspended, or whose verification is revoked, keeps their place but loses what it gave them.
create or replace function private.is_participant(activity_id uuid) returns boolean
  language sql stable security definer
  set search_path = ''
begin atomic
  select exists (
    select 1
    from public.activity_participants as p
    join public.profiles as caller on caller.id = p.user_id
    where p.activity_id = is_participant.activity_id
      and p.user_id = (select auth.uid())
      and p.status = 'joined'
      and caller.account_status = 'active'
      and caller.verification_status = 'verified'
  );
end;

-- The people going read the exact meeting point, as the host does (FR-ACT-08).
create policy activity_locations_participant_select on public.activity_locations
  for select to authenticated
  using (private.is_participant(activity_id));

-- Everyone reads their own row, whatever its status. The host and the people going also read who
-- else is going, but not anyone with a block between them, nor who left or was removed. A suspended
-- host reads none, since the activities policy already hides their activities from them.
create policy activity_participants_select on public.activity_participants
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or (
      status = 'joined'
      and not private.is_blocked(user_id)
      and (
        private.is_participant(activity_id)
        or exists (
          select 1
          from public.activities as a
          where a.id = activity_participants.activity_id and a.host_id = (select auth.uid())
        )
      )
    )
  );

grant select on public.activity_participants to authenticated;

-- As before, but has_joined asks only whether the caller is still going, not is_participant(): someone
-- whose verification was revoked keeps their place, and must not be offered it again.
create or replace function public.activity_public_summary(activity_id uuid)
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
    exists (
      select 1
      from public.activity_participants as own
      where own.activity_id = a.id and own.user_id = (select auth.uid()) and own.status = 'joined'
    )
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

-- Joins the caller to an activity (FR-ACT-05). Checks, in order, stopping at the first that fails: the
-- rate limit; not suspended; verified and over 18; an activity they can see; not cancelled or started;
-- not its host or its hostel's staff; not removed from it before; no block with anyone going; and a
-- place left. Someone already going succeeds first, so a retry changes nothing and uses no token.
create function public.join_activity(activity_id uuid) returns void
  language plpgsql security definer
  set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  profile public.profiles;
  activity public.activities;
begin
  if private.is_participant(join_activity.activity_id) then
    return;
  end if;

  perform private.consume_rate_limit(caller, 'join');

  -- Shared, so a suspension or revocation landing now waits for this call or is seen by it.
  select * into profile from public.profiles as p where p.id = caller for share;
  if not found or profile.account_status = 'deleted' then
    perform private.raise_error('NOT_ALLOWED');
  end if;
  if profile.account_status = 'suspended' then
    perform private.raise_error('SUSPENDED');
  end if;
  if profile.verification_status <> 'verified' or not profile.is_over_18 then
    perform private.raise_error('NOT_VERIFIED');
  end if;

  -- Locked before the checks below, so joins take turns and can't overfill it (NFR-REL-01). Each check
  -- is a statement of its own, so it sees what was committed while this one waited. A function that
  -- cancels or changes an activity, or blocks someone, must take this lock too. "No key" lets
  -- messages, which only refer to the activity, be sent meanwhile.
  select * into activity from public.activities as a where a.id = join_activity.activity_id for no key update;
  if not found or not private.can_see_host(activity.host_id) then
    perform private.raise_error('NOT_FOUND');
  end if;

  -- The same join, sent twice at once, got here first.
  if private.is_participant(activity.id) then
    return;
  end if;

  -- Any cancelled_at counts, even one later than private.now(), which is when this call began: the
  -- cancellation can have begun after it and still locked the activity first.
  if activity.cancelled_at is not null or activity.starts_at <= private.now() then
    perform private.raise_error('CLOSED');
  end if;

  if activity.host_id = caller
    or exists (
      select 1 from public.hostel_staff as s where s.hostel_id = activity.hostel_id and s.user_id = caller
    )
    or exists (
      select 1 from public.activity_participants as p
      where p.activity_id = activity.id and p.user_id = caller and p.status = 'removed'
    ) then
    perform private.raise_error('NOT_ALLOWED');
  end if;

  if exists (
    select 1 from public.activity_participants as p
    where p.activity_id = activity.id and p.status = 'joined' and private.is_blocked(p.user_id)
  ) then
    perform private.raise_error('BLOCKED');
  end if;

  if activity.max_participants <= (
    select s.joined_count from public.activity_status as s where s.activity_id = activity.id
  ) then
    perform private.raise_error('FULL');
  end if;

  -- Someone who left comes back on the same row.
  insert into public.activity_participants (activity_id, user_id, status, joined_at)
  values (activity.id, caller, 'joined', private.now())
  on conflict on constraint activity_participants_pkey
    do update set status = excluded.status, joined_at = excluded.joined_at, updated_at = null;

  insert into private.outbox_events (type, payload)
  values ('participant_joined', pg_catalog.jsonb_build_object('activity_id', activity.id, 'user_id', caller));
end;
$$;

-- Takes the caller out of an activity that hasn't started, which frees their place (FR-ACT-07). A host
-- cancels instead. Anyone who isn't going succeeds, whatever the activity, so the answer tells them
-- nothing about one they can't see. It needs no ID check or active account.
create function public.leave_activity(activity_id uuid) returns void
  language plpgsql security definer
  set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  activity public.activities;
begin
  select * into activity from public.activities as a where a.id = leave_activity.activity_id;
  if activity.host_id = caller then
    perform private.raise_error('NOT_ALLOWED');
  end if;

  update public.activity_participants as p
  set status = 'left', updated_at = private.now()
  where p.activity_id = activity.id and p.user_id = caller and p.status = 'joined';
  if not found then
    return;
  end if;

  -- Checked after the update, so only someone going is refused. The refusal undoes the update.
  if activity.starts_at <= private.now() then
    perform private.raise_error('CLOSED');
  end if;

  insert into private.outbox_events (type, payload)
  values ('participant_left', pg_catalog.jsonb_build_object('activity_id', activity.id, 'user_id', caller));
end;
$$;

grant execute on function public.join_activity(uuid), public.leave_activity(uuid) to authenticated;
