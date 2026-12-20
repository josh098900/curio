-- The caller's own ID check, for the Verify my ID page (FR-VER-06, FR-VER-08): where it stands, why
-- it failed or is final, and the tries left. The tries are in the private schema, which the Data API
-- never shows, and a refusal under 18 leaves no error code on the check, so the page can't work
-- either out for itself.
--
-- checking: a check is being looked at, so no new one can start until it ends.
-- reason: the latest check's error code while the person can try again; consent_declined or under_18
--   once refused, whichever check the refusal came from.
-- tries_left, next_try_at: what private.consume_rate_limit() would allow now, and when the next try
--   comes back; null with all three left. Tests hold the two equal.
create function public.my_verification()
  returns table (status text, checking boolean, reason text, tries_left integer, next_try_at timestamptz)
  language plpgsql stable security definer
  set search_path = ''
as $$
declare
  max_tries constant integer := 3;
  per_try constant interval := interval '8 hours';
  caller constant uuid := (select auth.uid());
  latest public.verification_sessions;
  bucket private.rate_limit_buckets;
  earned bigint;
begin
  select p.verification_status into status from public.profiles as p where p.id = caller;
  -- The sign-up trigger makes every profile, so a missing one is never a pass.
  if not found then
    perform private.raise_error('NOT_ALLOWED');
  end if;

  select s.* into latest
  from public.verification_sessions as s
  where s.user_id = caller
  order by s.created_at desc, s.id desc
  limit 1;

  checking := status not in ('verified', 'refused') and coalesce(latest.status = 'processing', false);
  reason := case status
    when 'requires_input' then latest.last_error_code
    when 'refused' then case
      when exists (
        select 1 from public.verification_sessions as s
        where s.user_id = caller and s.last_error_code = 'consent_declined'
      ) then 'consent_declined'
      else 'under_18'
    end
  end;

  select b.* into bucket
  from private.rate_limit_buckets as b
  where b.user_id = caller and b.action = 'verify';
  earned := floor(
    extract(epoch from greatest(private.now() - bucket.refilled_at, interval '0')) / extract(epoch from per_try)
  );
  tries_left := coalesce(least(bucket.tokens + earned, max_tries), max_tries);
  if tries_left < max_tries then
    next_try_at := bucket.refilled_at + per_try * (earned + 1);
  end if;
  return next;
end;
$$;

grant execute on function public.my_verification() to authenticated;
