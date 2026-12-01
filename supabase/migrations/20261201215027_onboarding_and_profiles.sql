-- Onboarding and the profile (T18; spec §9, §11): complete_onboarding(), update_profile() and
-- my_profile(); who can read profiles, and which of their columns; and who can write and read
-- profile photos.

-- Text as functions store it (data dictionary conventions): trimmed of the whitespace
-- private.trimmed_length ignores, in NFC form, as packages/contracts' toStoredText() stores it.
create function private.stored_text(value text) returns text
  language sql immutable
begin atomic
  select pg_catalog.normalize(pg_catalog.btrim(value,
    E'\t\n\x0b\f\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff'),
    'NFC');
end;

-- The terms and privacy notice version complete_onboarding accepts: packages/contracts'
-- TERMS_VERSION, which a test there checks against this. T19 sets the real version in both.
create function private.current_terms_version() returns text
  language sql immutable
begin atomic
  select '2026-12-01';
end;

-- What's wrong with a display name, as INVALID_INPUT's rule id, or null when nothing is: the
-- profiles CHECK's rules, reported as packages/contracts' checkText() reports them. Each measures
-- the text as it would be stored, so the package, this and the CHECK judge the same value.
create function private.display_name_rule(value text) returns text
  language sql immutable
begin atomic
  select case
    when value is null or private.trimmed_length(private.stored_text(value)) = 0 then 'required'
    when private.trimmed_length(private.stored_text(value)) > 40 then 'too_long'
    when not private.has_no_hidden_characters(private.stored_text(value)) then 'hidden_characters'
  end;
end;

-- Whether the caller's account is active: neither suspended nor deleted. Policies call it, so a
-- suspended account can't replace its photo, or read anyone else's profile (spec §13.1).
create function private.is_active() returns boolean
  language sql stable security definer
  set search_path = ''
begin atomic
  select exists (
    select 1 from public.profiles as p
    where p.id = (select auth.uid()) and p.account_status = 'active'
  );
end;

-- Whether the caller has finished onboarding, declaring 18 or over (FR-ACC-05): only then do they
-- see other people's profiles and photos (spec §13.1).
create function private.has_onboarded() returns boolean
  language sql stable security definer
  set search_path = ''
begin atomic
  select exists (
    select 1 from public.profiles as p
    where p.id = (select auth.uid()) and p.terms_accepted_at is not null
  );
end;

-- The caller's own profile, every column of it (open question 25): column grants keep the
-- verification, status and onboarding columns from everyone else.
create function public.my_profile() returns public.profiles
  language plpgsql stable security definer
  set search_path = ''
as $$
declare
  profile public.profiles;
begin
  select * into profile from public.profiles as p where p.id = (select auth.uid());
  -- The sign-up trigger makes every profile, so a missing one is never a pass.
  if not found then
    perform private.raise_error('NOT_ALLOWED');
  end if;
  return profile;
end;
$$;

-- S08: the name and both declarations (FR-ACC-05). Checks, in order: valid fields, then both
-- declarations true; someone already onboarded gets their profile back unchanged (DB-ONB-03).
create function public.complete_onboarding(
  display_name text, over_18 boolean, accepts_terms boolean, terms_version text
) returns public.profiles
  language plpgsql security definer
  set search_path = ''
as $$
declare
  problems jsonb := '{}';
  name_rule text := private.display_name_rule(complete_onboarding.display_name);
  profile public.profiles;
  failed_table text;
  failed_constraint text;
  failed_column text;
begin
  if name_rule is not null then
    problems := problems || pg_catalog.jsonb_build_object('display_name', name_rule);
  end if;
  -- Only the current version: a page left open can't record agreement to older terms.
  if complete_onboarding.terms_version is distinct from private.current_terms_version() then
    problems := problems || '{"terms_version": "invalid"}';
  end if;
  if problems <> '{}' then
    perform private.raise_error('INVALID_INPUT', problems);
  end if;

  if complete_onboarding.over_18 is not true then
    problems := problems || '{"over_18": "required"}';
  end if;
  if complete_onboarding.accepts_terms is not true then
    problems := problems || '{"accepts_terms": "required"}';
  end if;
  if problems <> '{}' then
    perform private.raise_error('INVALID_INPUT', problems);
  end if;

  -- Locked, so two calls at once can't both find the profile incomplete and both write.
  select * into profile from public.profiles as p where p.id = (select auth.uid()) for update;
  -- No profile, or an account being deleted, whose token can outlive it by a few minutes.
  if not found or profile.account_status = 'deleted' then
    perform private.raise_error('NOT_ALLOWED');
  end if;
  if profile.terms_accepted_at is not null then
    return profile;
  end if;

  update public.profiles as p
  set display_name = private.stored_text(complete_onboarding.display_name),
    over_18_declared_at = private.now(),
    terms_version = complete_onboarding.terms_version,
    terms_accepted_at = private.now()
  where p.id = profile.id
  returning * into profile;
  return profile;
exception
  when check_violation or not_null_violation then
    get stacked diagnostics
      failed_table = table_name, failed_constraint = constraint_name, failed_column = column_name;
    perform private.raise_constraint_error(failed_table, failed_constraint, failed_column);
end;
$$;

-- S07 and S32: the columns a person writes about themselves (FR-ACC-03). Checks, in order: not
-- suspended, valid fields, then the photo in the caller's own folder. Verification, role and
-- status aren't parameters (DB-PRO-05).
create function public.update_profile(
  display_name text, bio text, home_country text, languages text[], avatar_path text
) returns public.profiles
  language plpgsql security definer
  set search_path = ''
as $$
declare
  problems jsonb := '{}';
  name_rule text := private.display_name_rule(update_profile.display_name);
  profile public.profiles;
  failed_table text;
  failed_constraint text;
  failed_column text;
begin
  -- Locked, so a suspension can't land between this check and the write.
  select * into profile from public.profiles as p where p.id = (select auth.uid()) for update;
  -- No profile, or an account being deleted, whose token can outlive it by a few minutes.
  if not found or profile.account_status = 'deleted' then
    perform private.raise_error('NOT_ALLOWED');
  end if;
  if profile.account_status = 'suspended' then
    perform private.raise_error('SUSPENDED');
  end if;

  if name_rule is not null then
    problems := problems || pg_catalog.jsonb_build_object('display_name', name_rule);
  end if;
  if private.trimmed_length(private.stored_text(update_profile.bio)) > 300 then
    problems := problems || '{"bio": "too_long"}';
  end if;
  if update_profile.home_country is not null
    and not private.is_country_code(update_profile.home_country) then
    problems := problems || '{"home_country": "invalid"}';
  end if;
  if pg_catalog.cardinality(update_profile.languages) > 5 then
    problems := problems || '{"languages": "too_long"}';
  elsif not private.are_language_codes(coalesce(update_profile.languages, '{}')) then
    problems := problems || '{"languages": "invalid"}';
  end if;
  if problems <> '{}' then
    perform private.raise_error('INVALID_INPUT', problems);
  end if;

  -- The caller's own photo, <their id>/avatar, uploaded. Anything else gets the same answer, so
  -- this tells nobody whether someone else's file exists. The avatar_path CHECK is the backstop.
  if update_profile.avatar_path is not null and (
    update_profile.avatar_path <> profile.id::text || '/avatar'
    or not exists (
      select 1
      from storage.objects as o
      where o.bucket_id = 'avatars' and o.name = update_profile.avatar_path
    )
  ) then
    perform private.raise_error('INVALID_INPUT', '{"avatar_path": "invalid"}');
  end if;

  update public.profiles as p
  set display_name = private.stored_text(update_profile.display_name),
    bio = nullif(private.stored_text(update_profile.bio), ''),
    home_country = update_profile.home_country,
    languages = coalesce(update_profile.languages, '{}'),
    avatar_path = update_profile.avatar_path
  where p.id = profile.id
  returning * into profile;
  return profile;
exception
  when check_violation or not_null_violation then
    get stacked diagnostics
      failed_table = table_name, failed_constraint = constraint_name, failed_column = column_name;
    perform private.raise_constraint_error(failed_table, failed_constraint, failed_column);
end;
$$;

grant execute on function public.my_profile() to authenticated;
grant execute on function public.complete_onboarding(text, boolean, boolean, text) to authenticated;
grant execute on function public.update_profile(text, text, text, text[], text) to authenticated;

grant execute on function private.is_active() to authenticated;
grant execute on function private.has_onboarded() to authenticated;

-- Who reads profiles (spec §9, §13.1; open question 31): everyone sees their own; the admin sees
-- all; anyone else active and onboarded sees an onboarded, active profile unless a block stands
-- between them. Writes go only through the functions above, so clients get no insert, update or
-- delete policy.
create policy profiles_select on public.profiles
  for select to authenticated
  using (
    id = (select auth.uid())
    or (select private.is_admin())
    or (
      (select private.is_active()) and (select private.has_onboarded())
      and terms_accepted_at is not null and account_status = 'active' and not private.is_blocked(id)
    )
  );

-- The photo read rule below finds a profile by its photo.
create index profiles_avatar_path_idx on public.profiles (avatar_path);

-- What others can read (open question 11): never verification or account status, verification
-- time, role, the onboarding declarations and terms, or created_at (question 31). Owners read
-- their own through my_profile().
grant select (id, display_name, bio, avatar_path, home_country, languages, is_over_18, age_band)
  on public.profiles to authenticated;

-- Profile photos (data dictionary, the avatars bucket; open question 27; T18's plan and reviews).
-- Each active person writes only <their id>/avatar, which a new photo replaces. Their own photo is
-- theirs to read; anyone else only downloads it, through the Storage API as /avatars/<id> does, and
-- only while it's the current photo of a profile they can see (which needs them active and
-- onboarded), so blocks, suspensions and removing it hide the photo too. Never a signed URL, which
-- would outlive all three, nor a listing: Storage names the operation in storage.operation().
create policy avatars_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'avatars' and name = (select auth.uid())::text || '/avatar'
    and (select private.is_active())
  );

create policy avatars_update on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and name = (select auth.uid())::text || '/avatar')
  with check (
    bucket_id = 'avatars' and name = (select auth.uid())::text || '/avatar'
    and (select private.is_active())
  );

create policy avatars_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'avatars' and (
      name = (select auth.uid())::text || '/avatar'
      or (
        storage.allow_only_operation('object.get_authenticated')
        and exists (select 1 from public.profiles as p where p.avatar_path = objects.name)
      )
    )
  );
