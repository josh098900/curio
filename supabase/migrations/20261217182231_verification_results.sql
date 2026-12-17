-- Applying ID check results (T21): private.apply_verification_result(), who reads
-- verification_sessions, and who receives broadcasts on each person's user:<id> channel.

-- Applies an ID check's result, as the provider reports it when re-read, to its session and the
-- user's profile, in one transaction. The verification and stripe-webhook Edge Functions call it
-- over the direct connection; no client role can. The result holds only the provider's status,
-- its error code and the age band worked out in memory, so a date of birth never reaches the
-- database:
--   {"status": "requires_input" | "processing" | "verified" | "canceled",
--    "last_error_code": text or null, "age_band": "18-24" ... "55+" | "under_18" | null}
-- A verified result has a band, or none with last_error_code "age_unreadable" when the date of
-- birth couldn't be read: that session stays verified, and the person checks again with a new one.
-- Returns 'applied' when it wrote anything, 'unchanged' when the result changes nothing, and
-- 'ignored' for a session Curio doesn't know, for the Edge Functions to log.
--
-- A session that's verified, canceled or refused never changes again. Between requires_input and
-- processing the latest call wins, since the provider's session carries no time to order them by.
-- A refusal (consent declined, or under 18 by the provider's own check or by the band) is about
-- the person, so it refuses the profile whichever of their checks it comes from. Any other result
-- changes the profile only from the user's latest session, so a late result for an older one
-- can't overwrite a newer one, and on a revoked profile only from a session started after the
-- revocation. A verified profile changes only through a revocation, and a refused one never. A
-- deleted account records nothing more, not even its session's result, so no age band comes
-- back. A suspended account's results still apply: the ID check is separate from a suspension.
-- Status and band are checked before anything is written, and last_error_code has no
-- constraint, so no constraint error can carry the result's text.
create function private.apply_verification_result(session_id text, result jsonb) returns text
  language plpgsql security definer
  set search_path = ''
as $$
declare
  -- Error codes that refuse the person, and are final.
  refusals constant text[] := array['consent_declined', 'under_supported_age'];
  moment timestamptz := private.now();
  new_status text := result ->> 'status';
  new_error text := result ->> 'last_error_code';
  new_band text := result ->> 'age_band';
  problems jsonb := '{}';
  checked public.verification_sessions;
  profile public.profiles;
  session_written boolean;
  target text;
  latest_id uuid;
  revoked_at timestamptz;
begin
  if new_status is null then
    problems := problems || '{"status": "required"}';
  elsif new_status not in ('requires_input', 'processing', 'verified', 'canceled') then
    problems := problems || '{"status": "invalid"}';
  -- Nobody is verified without a known age.
  elsif new_status = 'verified' and new_band is null and new_error is distinct from 'age_unreadable' then
    problems := problems || '{"age_band": "required"}';
  elsif new_status = 'verified' and new_band not in ('18-24', '25-34', '35-44', '45-54', '55+', 'under_18') then
    problems := problems || '{"age_band": "invalid"}';
  elsif new_status = 'verified' and new_band is not null and new_error is not null then
    problems := problems || '{"last_error_code": "invalid"}';
  end if;
  if pg_catalog.jsonb_typeof(result -> 'last_error_code') not in ('string', 'null') then
    problems := problems || '{"last_error_code": "invalid"}';
  end if;
  if problems <> '{}' then
    perform private.raise_error('INVALID_INPUT', problems);
  end if;

  -- The profile first, then the session: two calls for one person take turns, the second waiting
  -- for the first, and can't deadlock. No key update, as the update below takes, so new rows
  -- that reference the profile aren't held up. A session goes only with its profile, so once
  -- the profile is locked the session is there.
  select p.* into profile
  from public.profiles as p
  join public.verification_sessions as s on s.user_id = p.id
  where s.provider_session_id = apply_verification_result.session_id
  for no key update of p;
  if not found then
    return 'ignored';
  end if;
  select s.* into checked
  from public.verification_sessions as s
  where s.provider_session_id = apply_verification_result.session_id
  for update;

  if profile.account_status = 'deleted'
    or checked.status in ('verified', 'canceled')
    or (checked.status = 'requires_input' and checked.last_error_code = any(refusals))
  then
    return 'unchanged';
  end if;

  session_written := (checked.status, checked.last_error_code) is distinct from (new_status, new_error);
  if session_written then
    update public.verification_sessions as s
    set status = new_status, last_error_code = new_error, updated_at = moment
    where s.id = checked.id;
  end if;

  target := case
    when new_status = 'requires_input' and new_error = any(refusals) then 'refused'
    when new_status = 'verified' and new_band = 'under_18' then 'refused'
    -- A new check starts as requires_input with no error.
    when new_status = 'processing' or (new_status = 'requires_input' and new_error is null) then 'pending'
    when new_status = 'requires_input' then 'requires_input'
    -- The date of birth couldn't be read: the person checks again.
    when new_status = 'verified' and new_band is null then 'requires_input'
    when new_status = 'verified' then 'verified'
    -- canceled
    else 'unverified'
  end;

  -- The latest session by start time, then id, so exactly one counts.
  select s.id into latest_id
  from public.verification_sessions as s
  where s.user_id = profile.id
  order by s.created_at desc, s.id desc
  limit 1;

  if profile.verification_status = 'revoked' then
    select pg_catalog.max(a.created_at) into revoked_at
    from public.audit_log as a
    where a.subject_id = profile.id and a.action = 'revoke_verification';
  end if;

  if profile.verification_status in ('verified', 'refused')
    or (target <> 'refused' and (
      latest_id <> checked.id
      -- A revoked profile with no revocation on record stays as it is.
      or (profile.verification_status = 'revoked' and not coalesce(checked.created_at > revoked_at, false))
    ))
    or (profile.verification_status = target and not session_written)
  then
    return case when session_written then 'applied' else 'unchanged' end;
  end if;

  -- Only the columns the new status needs: a band and the time for a verified result, and no
  -- band for a refusal.
  update public.profiles as p
  set verification_status = target,
    is_over_18 = case target when 'verified' then true when 'refused' then false else p.is_over_18 end,
    age_band = case target when 'verified' then new_band when 'refused' then null else p.age_band end,
    verified_at = case target when 'verified' then moment else p.verified_at end
  where p.id = profile.id and p.verification_status <> target;

  -- Sent whenever the person's status or current check changes, such as a new reason to try
  -- again. The app re-reads its own profile and sessions on this notice, so it carries no data.
  perform realtime.send('{}'::jsonb, 'verification', 'user:' || profile.id::text, true);
  return 'applied';
end;
$$;

-- Each person reads their own checks; only the server writes them.
create policy verification_sessions_select on public.verification_sessions
  for select to authenticated
  using (user_id = (select auth.uid()));

grant select on public.verification_sessions to authenticated;

-- Realtime lets a client join a private channel only if this policy shows it the channel's
-- broadcasts. Each person receives on their own user:<id> channel alone. With no insert policy,
-- no client can send on it: only the database does.
create policy user_channel_receive on realtime.messages
  for select to authenticated
  using (extension = 'broadcast' and topic = 'user:' || (select auth.uid())::text);
