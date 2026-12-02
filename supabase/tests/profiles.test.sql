-- Onboarding, the profile and who reads it (T18; spec §9, §11; test specification §3):
-- complete_onboarding(), update_profile(), my_profile(), the profiles access rules and column
-- grants, and the avatars bucket's policies.
begin;
create extension if not exists pgtap with schema extensions;
select plan(95);

select tests.set_clock();

-- INVALID_INPUT's field details, which reach PostgREST as the error's detail.
create function pg_temp.details_of(statement text) returns jsonb
  language plpgsql
as $$
declare
  error_detail text;
begin
  execute statement;
  return null;
exception when others then
  get stacked diagnostics error_detail = pg_exception_detail;
  return nullif(error_detail, '')::jsonb;
end;
$$;
grant execute on function pg_temp.details_of(text) to authenticated;

-- A photo, as the Storage API stores one: a row in storage.objects, written as the uploader.
create function pg_temp.upload(path text) returns void
  language sql
as $$
  insert into storage.objects (bucket_id, name) values ('avatars', path);
$$;
grant execute on function pg_temp.upload(text) to authenticated;

-- complete_onboarding: nova hasn't onboarded yet.
select tests.act_as('nova');

select throws_ok(
  $$ select public.complete_onboarding('Nova', false, true, '2026-12-01') $$,
  'PT422', 'INVALID_INPUT', 'DB-ONB-02 not declaring 18 or over is refused'
);
select is(
  pg_temp.details_of($$ select public.complete_onboarding('Nova', true, false, '2026-12-01') $$),
  '{"accepts_terms": "required"}',
  'DB-ONB-02 not accepting the terms is refused, naming the box'
);
select is(
  pg_temp.details_of($$ select public.complete_onboarding('', true, true, '2026-12-01') $$),
  '{"display_name": "required"}',
  'DB-ONB-04 an empty name is refused'
);
select is(
  pg_temp.details_of(format(
    'select public.complete_onboarding(%L, true, true, %L)', repeat('a', 41), '2026-12-01'
  )),
  '{"display_name": "too_long"}',
  'DB-ONB-04 a name of 41 characters is refused'
);
select is(
  pg_temp.details_of(format(
    'select public.complete_onboarding(%L, true, true, %L)', 'No' || chr(8203) || 'va', '2026-12-01'
  )),
  '{"display_name": "hidden_characters"}',
  'DB-ONB-04 a name holding a zero-width space is refused'
);
select is(
  pg_temp.details_of($$ select public.complete_onboarding('Nova', true, true, '2026-11') $$),
  '{"terms_version": "invalid"}',
  'DB-ONB-05 terms other than the current version are refused'
);
select is(
  pg_temp.details_of($$ select public.complete_onboarding('', false, false, '2026-12-01') $$),
  '{"display_name": "required"}',
  'DB-ONB-04 the fields are checked before the declarations'
);

select tests.stop_acting();
select row_eq(
  $$ select display_name, over_18_declared_at, terms_version, terms_accepted_at
     from public.profiles where id = tests.id('nova') $$,
  row(null::text, null::timestamptz, null::text, null::timestamptz),
  'DB-ONB-02 a refusal changes nothing'
);

select tests.act_as('nova');
select is(
  (public.complete_onboarding('  Nova  ', true, true, '2026-12-01')).display_name,
  'Nova',
  'DB-ONB-01 nova onboards, with the name stored trimmed'
);
select tests.stop_acting();
select row_eq(
  $$ select over_18_declared_at, terms_version, terms_accepted_at
     from public.profiles where id = tests.id('nova') $$,
  row(tests.seed_time(), '2026-12-01'::text, tests.seed_time()),
  'DB-ONB-01 both declarations are timed, with the terms version'
);

select tests.set_clock(tests.seed_time() + interval '1 day');
select tests.act_as('nova');
select row_eq(
  $$ select (p).display_name, (p).terms_accepted_at, (p).over_18_declared_at
     from (select public.complete_onboarding('Someone else', true, true, '2026-12-01') as p) as call $$,
  row('Nova'::text, tests.seed_time(), tests.seed_time()),
  'DB-ONB-03 onboarding again returns the profile unchanged'
);
select tests.stop_acting();
select is(
  (select display_name from public.profiles where id = tests.id('nova')),
  'Nova',
  'DB-ONB-03 and changes nothing'
);
select tests.set_clock();

-- DB-ONB-06: no profile, which the sign-up trigger prevents, or an account being deleted.
select tests.stop_acting();
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "99999999-9999-4999-8999-999999999999", "role": "authenticated"}', true);
select throws_ok($$ select public.my_profile() $$, 'PT403', 'NOT_ALLOWED',
  'DB-ONB-06 my_profile() refuses a caller with no profile');
select throws_ok($$ select public.complete_onboarding('Ghost', true, true, '2026-12-01') $$, 'PT403', 'NOT_ALLOWED',
  'DB-ONB-06 complete_onboarding refuses a caller with no profile');
select throws_ok($$ select public.update_profile('Ghost', null, null, '{}', null) $$, 'PT403', 'NOT_ALLOWED',
  'DB-ONB-06 update_profile refuses a caller with no profile');
select tests.stop_acting();
update public.profiles set account_status = 'deleted' where id = tests.id('rex');
select tests.act_as('rex');
select throws_ok($$ select public.update_profile('Rex', null, null, '{}', null) $$, 'PT403', 'NOT_ALLOWED',
  'DB-ONB-06 update_profile refuses an account being deleted');
select throws_ok($$ select public.complete_onboarding('Rex', true, true, '2026-12-01') $$, 'PT403', 'NOT_ALLOWED',
  'DB-ONB-06 so does complete_onboarding');
select tests.stop_acting();
update public.profiles set account_status = 'active' where id = tests.id('rex');

-- update_profile.
select tests.act_as('uma');
select is(
  (public.update_profile('  Uma Bell ', ' Hello! ', 'PT', '{en,pt}', null)).display_name,
  'Uma Bell',
  'DB-PRO-01 valid changes are saved'
);
select tests.stop_acting();
select row_eq(
  $$ select display_name, bio, home_country, languages, avatar_path
     from public.profiles where id = tests.id('uma') $$,
  row('Uma Bell'::text, 'Hello!'::text, 'PT'::text, '{en,pt}'::text[], null::text),
  'DB-PRO-01 every field as stored, text trimmed'
);

select tests.act_as('uma');
select lives_ok(
  format('select pg_temp.upload(%L)', tests.id('uma') || '/avatar'),
  'DB-PRO-01 uma uploads her photo'
);
select is(
  (public.update_profile('Uma', null, null, '{}', tests.id('uma') || '/avatar')).avatar_path,
  tests.id('uma') || '/avatar',
  'DB-PRO-01 and makes it her profile photo, clearing the rest'
);
select is(
  pg_temp.details_of(format(
    'select public.update_profile(%L, null, null, null, null)', repeat('a', 41)
  )),
  '{"display_name": "too_long"}',
  'DB-PRO-07 an invalid name is refused'
);
select is(
  pg_temp.details_of($$ select public.update_profile('Uma', null, 'XK', '{en,xx}', null) $$),
  '{"home_country": "invalid", "languages": "invalid"}',
  'DB-PRO-07 an unknown country and language are refused together'
);
select is(
  pg_temp.details_of($$ select public.update_profile('Uma', null, null, '{en,pt,es,fr,de,it}', null) $$),
  '{"languages": "too_long"}',
  'DB-PRO-07 six languages are refused'
);
select is(
  pg_temp.details_of($$ select public.update_profile('Uma', null, null, '{en,en}', null) $$),
  '{"languages": "invalid"}',
  'DB-PRO-07 a language given twice is refused'
);

select is(
  pg_catalog.char_length((public.update_profile(repeat('e' || chr(769), 40), null, null, '{}', null)).display_name),
  40,
  'DB-PRO-01 a name of 40 letters typed with separate accents is saved, counted as it''s stored'
);
select is(
  (public.update_profile('Uma', repeat('b', 300), null, '{}', null)).bio,
  repeat('b', 300),
  'DB-PRO-04 a bio of 300 characters is saved'
);
select is(
  pg_temp.details_of(format('select public.update_profile(%L, %L, null, null, null)', 'Uma', repeat('b', 301))),
  '{"bio": "too_long"}',
  'DB-PRO-04 a bio of 301 characters is refused'
);

select tests.act_as('vic');
select lives_ok(format('select pg_temp.upload(%L)', tests.id('vic') || '/avatar'), 'vic uploads a photo');
select tests.act_as('uma');
select is(
  pg_temp.details_of(format('select public.update_profile(%L, null, null, null, %L)', 'Uma', tests.id('vic') || '/avatar')),
  '{"avatar_path": "invalid"}',
  'DB-PRO-03 a photo in another user''s folder is refused'
);
select is(
  pg_temp.details_of(format('select public.update_profile(%L, null, null, null, %L)', 'Uma', tests.id('uma') || '/avatar-2')),
  '{"avatar_path": "invalid"}',
  'DB-PRO-08 a photo in her second name that was never uploaded is refused'
);
select is(
  pg_temp.details_of(format('select public.update_profile(%L, null, null, null, %L)', '', tests.id('vic') || '/avatar')),
  '{"display_name": "required"}',
  'DB-PRO-03 the fields are checked before the photo'
);

-- A new photo goes into the name that isn't current, and saving makes it current.
select lives_ok(
  format('select pg_temp.upload(%L)', tests.id('uma') || '/avatar-2'),
  'DB-PRO-08 uma uploads a new photo into her second name'
);
select is(
  (public.update_profile('Uma', null, null, '{}', tests.id('uma') || '/avatar-2')).avatar_path,
  tests.id('uma') || '/avatar-2',
  'DB-PRO-08 and saving makes it her profile photo'
);
select tests.stop_acting();
insert into storage.objects (bucket_id, name) values ('avatars', tests.id('uma') || '/avatar-3');
select tests.act_as('uma');
select is(
  pg_temp.details_of(format('select public.update_profile(%L, null, null, null, %L)', 'Uma', tests.id('uma') || '/avatar-3')),
  '{"avatar_path": "invalid"}',
  'DB-PRO-08 a photo under any other name in her own folder is refused'
);

select tests.act_as('sam');
select throws_ok(
  $$ select public.update_profile('Sam', null, null, '{}', null) $$,
  'PT403', 'SUSPENDED', 'DB-PRO-02 sam, suspended, is refused'
);
select throws_ok(
  $$ select public.update_profile('', null, 'XK', '{}', null) $$,
  'PT403', 'SUSPENDED', 'DB-PRO-02 suspension is checked before the fields'
);

select is(
  (select proargnames from pg_proc where oid = 'public.update_profile(text, text, text, text[], text)'::regprocedure),
  array['display_name', 'bio', 'home_country', 'languages', 'avatar_path'],
  'DB-PRO-05 update_profile takes only the fields a person writes'
);
select is(
  (select proargnames from pg_proc where oid = 'public.complete_onboarding(text, boolean, boolean, text)'::regprocedure),
  array['display_name', 'over_18', 'accepts_terms', 'terms_version'],
  'DB-PRO-05 complete_onboarding takes only the name and the declarations'
);
-- my_profile: the caller's own row, restricted columns included.
select tests.act_as('uma');
select row_eq(
  $$ select (p).id, (p).verification_status, (p).account_status, (p).role, (p).terms_version
     from (select public.my_profile() as p) as call $$,
  row(tests.id('uma'), 'unverified'::text, 'active'::text, 'traveller'::text, '2026-11'::text),
  'DB-PRO-06 my_profile() is the caller''s own whole row'
);
select tests.act_as('sam');
select is((public.my_profile()).account_status, 'suspended', 'DB-PRO-06 sam can read that he''s suspended');
select tests.act_as('anon');
select throws_ok($$ select public.my_profile() $$, '42501', null, 'DB-PRO-06 someone signed out can''t call it');

-- Who reads profiles, and which columns.
select tests.act_as('uma');
select row_eq(
  format('select display_name, home_country, languages, age_band, is_over_18 from public.profiles where id = %L', tests.id('vic')),
  row('Vic'::text, 'GB'::text, '{en,pt}'::text[], '18-24'::text, true),
  'DB-RLS-02 uma reads vic''s public fields'
);
select throws_ok(
  format('select %I from public.profiles where id = %L', c.column_name, tests.id('vic')),
  '42501', null,
  format('DB-RLS-02 uma can''t read vic''s %s', c.column_name)
)
from unnest(array[
  'verification_status', 'verified_at', 'account_status', 'role', 'over_18_declared_at', 'terms_version',
  'terms_accepted_at', 'created_at'
]) as c (column_name);

select set_eq(
  $$ select column_name::text from information_schema.column_privileges
     where table_schema = 'public' and table_name = 'profiles' and grantee = 'authenticated'
       and privilege_type = 'SELECT' $$,
  $$ values ('id'), ('display_name'), ('bio'), ('avatar_path'), ('home_country'), ('languages'),
            ('is_over_18'), ('age_band') $$,
  'DB-RLS-02 others may read exactly these eight columns'
);

select tests.act_as('bea');
select is_empty(format('select id from public.profiles where id = %L', tests.id('hal')), 'DB-RLS-03 bea can''t see hal');
select tests.act_as('hal');
select is_empty(format('select id from public.profiles where id = %L', tests.id('bea')), 'DB-RLS-03 hal can''t see bea');

select tests.stop_acting();
update public.profiles set account_status = 'deleted' where id = tests.id('ref');
update public.profiles set over_18_declared_at = null, terms_version = null, terms_accepted_at = null
  where id = tests.id('pia');
select tests.act_as('uma');
select is_empty(format('select id from public.profiles where id = %L', tests.id('sam')), 'DB-RLS-04 uma can''t see sam, suspended');
select is_empty(format('select id from public.profiles where id = %L', tests.id('ref')), 'DB-RLS-04 nor a deleted account');
select is_empty(format('select id from public.profiles where id = %L', tests.id('pia')), 'DB-RLS-37 nor someone not yet onboarded');
select isnt_empty(format('select id from public.profiles where id = %L', tests.id('uma')), 'DB-RLS-04 uma sees her own');
select tests.act_as('adm');
select set_eq(
  format('select id from public.profiles where id in (%L, %L, %L)', tests.id('sam'), tests.id('ref'), tests.id('pia')),
  format('values (%L::uuid), (%L::uuid), (%L::uuid)', tests.id('sam'), tests.id('ref'), tests.id('pia')),
  'DB-RLS-04 the admin sees them all'
);

select tests.act_as('pia');
select is_empty(format('select id from public.profiles where id = %L', tests.id('vic')),
  'DB-RLS-37 pia, not yet onboarded, sees nobody else''s profile');
select isnt_empty(format('select id from public.profiles where id = %L', tests.id('pia')),
  'DB-RLS-37 though she sees her own');
select tests.act_as('sam');
select is_empty(format('select id from public.profiles where id = %L', tests.id('vic')),
  'DB-RLS-37 sam, suspended, sees nobody else''s profile');
select isnt_empty(format('select id from public.profiles where id = %L', tests.id('sam')),
  'DB-RLS-37 though he sees his own');

select tests.act_as('uma');
select throws_ok(
  format('update public.profiles set %I = %s where id = %L', c.column_name, c.value, tests.id('uma')),
  '42501', null,
  format('DB-RLS-05 uma can''t set her own %s', c.column_name)
)
from (values
  ('verification_status', $$'verified'$$), ('is_over_18', 'true'), ('age_band', $$'25-34'$$),
  ('role', $$'admin'$$), ('account_status', $$'active'$$)
) as c (column_name, value);

select throws_ok(
  format('update public.profiles set display_name = %L where id = %L', 'Hacked', tests.id('vic')),
  '42501', null, 'DB-RLS-06 uma can''t update vic''s profile'
);
select throws_ok(
  format('delete from public.profiles where id = %L', tests.id('vic')),
  '42501', null, 'DB-RLS-06 nor delete it'
);

-- Photo writes: each person writes only their two names, <their id>/avatar and avatar-2.
select tests.act_as('vic');
select throws_ok(
  format('select pg_temp.upload(%L)', tests.id('hal') || '/avatar'),
  '42501', null, 'DB-RLS-28 vic can''t upload into hal''s folder'
);
select throws_ok(
  format('select pg_temp.upload(%L)', tests.id('hal') || '/avatar-2'),
  '42501', null, 'DB-RLS-28 nor into hal''s second name'
);
select lives_ok(
  format('select pg_temp.upload(%L)', tests.id('vic') || '/avatar-2'),
  'DB-RLS-28 vic writes his second name'
);
select throws_ok(
  format('select pg_temp.upload(%L)', tests.id('vic') || '/avatar-3'),
  '42501', null, 'DB-RLS-28 but can''t keep a third file in his own'
);
select is_empty(
  format(
    'update storage.objects set metadata = %L where bucket_id = %L and name = %L returning name',
    '{"replaced": true}', 'avatars', tests.id('uma') || '/avatar'
  ),
  'DB-RLS-28 nor overwrite uma''s photo'
);
select isnt_empty(
  format(
    'update storage.objects set metadata = %L where bucket_id = %L and name = %L returning name',
    '{"replaced": true}', 'avatars', tests.id('vic') || '/avatar'
  ),
  'DB-RLS-28 vic can replace his own'
);
select throws_ok(
  format('update storage.objects set name = %L where bucket_id = %L and name = %L',
         tests.id('hal') || '/avatar', 'avatars', tests.id('vic') || '/avatar'),
  '42501', null, 'DB-RLS-28 nor move his own onto hal''s path'
);
select throws_ok(
  format('update storage.objects set name = %L where bucket_id = %L and name = %L',
         tests.id('hal') || '/avatar-2', 'avatars', tests.id('vic') || '/avatar'),
  '42501', null, 'DB-RLS-28 nor onto hal''s second name'
);
select tests.act_as('sam');
select throws_ok(
  format('select pg_temp.upload(%L)', tests.id('sam') || '/avatar'),
  '42501', null, 'DB-RLS-28 sam, suspended, can''t upload a photo'
);
select throws_ok(
  format('select pg_temp.upload(%L)', tests.id('sam') || '/avatar-2'),
  '42501', null, 'DB-RLS-28 nor into his second name'
);

-- Photo reads: only a download, as the Storage API names it in storage.operation(), and only while
-- it's the current photo of a profile the reader can see.
select tests.stop_acting();
select set_config('storage.operation', 'object.get_authenticated', true);
update public.profiles set avatar_path = id::text || '/avatar' where id in (tests.id('hal'), tests.id('sam'));
insert into storage.objects (bucket_id, name)
  values ('avatars', tests.id('hal') || '/avatar'), ('avatars', tests.id('hal') || '/avatar-2'),
    ('avatars', tests.id('sam') || '/avatar');

select tests.act_as('uma');
select isnt_empty(
  format('select name from storage.objects where name = %L', tests.id('hal') || '/avatar'),
  'DB-RLS-35 uma reads hal''s photo'
);
select is_empty(
  format('select name from storage.objects where name = %L', tests.id('hal') || '/avatar-2'),
  'DB-RLS-36 but not the new one in his other name, before he saves his profile'
);
select tests.act_as('hal');
select isnt_empty(
  format('select name from storage.objects where name = %L', tests.id('hal') || '/avatar-2'),
  'DB-RLS-36 though hal reads his own new one'
);
select tests.act_as('uma');
select is_empty(
  format('select name from storage.objects where name = %L', tests.id('sam') || '/avatar'),
  'DB-RLS-35 but not sam''s, suspended'
);
select set_config('storage.operation', 'object.sign', true);
select is_empty(
  format('select name from storage.objects where name = %L', tests.id('hal') || '/avatar'),
  'DB-RLS-35 nor sign a URL for it, which would outlive a block or its removal'
);
select set_config('storage.operation', 'object.list', true);
select is_empty(
  format('select name from storage.objects where name like %L', tests.id('hal') || '/%'),
  'DB-RLS-35 nor list hal''s folder'
);
select set_config('storage.operation', 'object.get_authenticated', true);
select tests.act_as('bea');
select is_empty(
  format('select name from storage.objects where name = %L', tests.id('hal') || '/avatar'),
  'DB-RLS-35 bea can''t read hal''s photo, with a block between them'
);
select tests.act_as('adm');
select isnt_empty(
  format('select name from storage.objects where name = %L', tests.id('sam') || '/avatar'),
  'DB-RLS-35 the admin reads sam''s'
);
-- Storage replaces a photo with an upsert, which the update policy checks.
select tests.act_as('sam');
select throws_ok(
  format('update storage.objects set metadata = %L where bucket_id = %L and name = %L',
         '{"replaced": true}', 'avatars', tests.id('sam') || '/avatar'),
  '42501', null, 'DB-RLS-28 sam, suspended, can''t replace the photo he already has'
);

select tests.act_as('uma');
select is_empty(
  format('select name from storage.objects where name = %L', tests.id('vic') || '/avatar'),
  'DB-RLS-36 uma can''t read a photo vic never put on his profile'
);
select tests.act_as('vic');
select isnt_empty(
  format('select name from storage.objects where name = %L', tests.id('vic') || '/avatar'),
  'DB-RLS-36 vic reads his own'
);
select set_config('storage.operation', 'object.sign', true);
select isnt_empty(
  format('select name from storage.objects where name = %L', tests.id('vic') || '/avatar'),
  'DB-RLS-36 and may sign a URL for it'
);
select set_config('storage.operation', 'object.get_authenticated', true);
select tests.act_as('hal');
select lives_ok($$ select public.update_profile('Hal', null, 'PT', '{pt,en}', null) $$, 'hal removes his photo');
select tests.act_as('uma');
select is_empty(
  format('select name from storage.objects where name = %L', tests.id('hal') || '/avatar'),
  'DB-RLS-36 once hal removes his photo, uma can''t read it'
);
select tests.act_as('hal');
select isnt_empty(
  format('select name from storage.objects where name = %L', tests.id('hal') || '/avatar'),
  'DB-RLS-36 though hal still can'
);

select tests.stop_acting();
select * from finish();
rollback;
