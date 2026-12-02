-- Two photo names per person (T18's follow-ups; data dictionary, the avatars bucket; spec §9, §11):
-- <id>/avatar and <id>/avatar-2. A new photo goes into whichever isn't the profile's current
-- avatar_path, and update_profile makes it current, so others never see it before the profile is
-- saved, and a save that fails leaves the old photo showing. The other name keeps the previous
-- photo, which only its owner reads, until the next new photo replaces it.

-- As before, but the photo may be either of the caller's two names.
create or replace function public.update_profile(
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

  -- One of the caller's two photo names, uploaded. Anything else gets the same answer, so this
  -- tells nobody whether someone else's file exists. The avatar_path CHECK is the backstop.
  if update_profile.avatar_path is not null and (
    update_profile.avatar_path not in (profile.id::text || '/avatar', profile.id::text || '/avatar-2')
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

-- Each active person writes only their two names; owners read both, and anyone else still only
-- downloads the current photo of a profile they can see.
drop policy avatars_insert on storage.objects;
drop policy avatars_update on storage.objects;
drop policy avatars_select on storage.objects;

create policy avatars_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and name in ((select auth.uid())::text || '/avatar', (select auth.uid())::text || '/avatar-2')
    and (select private.is_active())
  );

create policy avatars_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'avatars'
    and name in ((select auth.uid())::text || '/avatar', (select auth.uid())::text || '/avatar-2')
  )
  with check (
    bucket_id = 'avatars'
    and name in ((select auth.uid())::text || '/avatar', (select auth.uid())::text || '/avatar-2')
    and (select private.is_active())
  );

create policy avatars_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'avatars' and (
      name in ((select auth.uid())::text || '/avatar', (select auth.uid())::text || '/avatar-2')
      or (
        storage.allow_only_operation('object.get_authenticated')
        and exists (select 1 from public.profiles as p where p.avatar_path = objects.name)
      )
    )
  );
