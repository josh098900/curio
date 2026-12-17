-- Applying an ID check's result (T21): private.apply_verification_result(), who reads
-- verification_sessions, and who receives the user:<id> channel. The function is server only, so
-- these call it as the database owner, as the Edge Functions do. Each result is what the provider
-- reports when re-read: its status, its error code and the age band worked out in memory.
begin;
create extension if not exists pgtap with schema extensions;
select plan(72);

select tests.set_clock();

-- Accounts made here, by name, for cases that need a state the cast doesn't have.
create temporary table made_here (name text primary key, id uuid not null default gen_random_uuid());
insert into made_here (name) values
  ('young'), ('minor'), ('blurred'), ('quits'), ('paused'), ('gone'),
  ('old_under_18'), ('old_consent'), ('old_supported_age'), ('revoked');

create function pg_temp.made(person text) returns uuid
  language sql stable
as $$
  select m.id from made_here as m where m.name = person;
$$;

create function pg_temp.apply(session_id text, status text, error_code text default null, band text default null)
  returns text
  language sql
as $$
  select private.apply_verification_result(
    session_id, jsonb_build_object('status', status, 'last_error_code', error_code, 'age_band', band)
  );
$$;

create function pg_temp.profile_of(person uuid)
  returns table (verification_status text, is_over_18 boolean, age_band text, verified_at timestamptz)
  language sql
as $$
  select p.verification_status, p.is_over_18, p.age_band, p.verified_at from public.profiles as p where p.id = person;
$$;

create function pg_temp.session_of(provider_session_id text)
  returns table (status text, last_error_code text, updated_at timestamptz)
  language sql
as $$
  select s.status, s.last_error_code, s.updated_at
  from public.verification_sessions as s
  where s.provider_session_id = session_of.provider_session_id;
$$;

create function pg_temp.broadcasts(person uuid) returns bigint
  language sql
as $$
  select count(*) from realtime.messages as m where m.topic = 'user:' || person and m.extension = 'broadcast';
$$;

-- A session as the verification function records it when the provider creates one.
create function pg_temp.start(person uuid, provider_session_id text, started_ago interval,
                              status text default 'requires_input', id uuid default gen_random_uuid())
  returns void
  language sql
as $$
  insert into public.verification_sessions (id, user_id, provider, provider_session_id, status, created_at, updated_at)
  values (id, person, 'stripe', provider_session_id, status, tests.seed_time() - started_ago, tests.seed_time() - started_ago);
$$;

-- The error a result is refused with: its SQLSTATE, message and details. The session is one Curio
-- doesn't know, so a result that got past the checks would be ignored instead.
create function pg_temp.refusal(result jsonb) returns text
  language plpgsql
as $$
declare
  error_state text;
  error_message text;
  error_detail text;
begin
  perform private.apply_verification_result('vs_unknown', result);
  return 'no error';
exception when others then
  get stacked diagnostics error_state = returned_sqlstate, error_message = message_text,
    error_detail = pg_exception_detail;
  return concat_ws(' ', error_state, error_message, nullif(error_detail, ''));
end;
$$;

-- Everything the function could write, but for one session's row if named, so a call that should
-- change nothing, or only that row, can be compared in full.
create function pg_temp.snapshot(except_session text default null) returns text
  language sql
as $$
  select concat_ws(' ',
    (select md5(string_agg(s::text, ',' order by s.id)) from public.verification_sessions as s
     where s.provider_session_id is distinct from except_session),
    (select md5(string_agg(p::text, ',' order by p.id)) from public.profiles as p),
    (select count(*) from realtime.messages));
$$;

create temporary table before (label text primary key, snapshot text not null);

-- Joining a private channel, as Realtime checks it: whether the person may receive broadcasts on
-- the topic, then whether they may send on it.
create function pg_temp.channel(person text, topic text) returns boolean[]
  language sql
as $$
  select a.read_allowed || a.write_allowed
  from realtime.authorize(
    case when person = 'anon' then 'anon' else 'authenticated' end,
    topic,
    case when person = 'anon' then '{"role": "anon"}'
      else json_build_object('sub', tests.id(person), 'role', 'authenticated')::text end,
    case when person = 'anon' then '' else tests.id(person)::text end,
    '{}', array['broadcast'], array['broadcast']
  ) as a;
$$;

-- Each made account is pending, with a check in processing named vs_<name>; paused is suspended
-- and gone deleted.
insert into auth.users (id, email) select m.id, m.name || '@example.com' from made_here as m;
update public.profiles as p
set verification_status = 'pending',
  account_status = case m.name when 'paused' then 'suspended' when 'gone' then 'deleted' else 'active' end
from made_here as m
where p.id = m.id;
select pg_temp.start(m.id, 'vs_' || m.name, interval '30 minutes', 'processing') from made_here as m;
-- The old_ accounts have since started a newer check, so their first is an older one.
select pg_temp.start(m.id, 'vs_' || m.name || '_2', interval '10 minutes') from made_here as m where m.name like 'old%';
-- revoked was verified, aged 25-34, then revoked 5 days ago; their check in processing started
-- the day before that.
update public.profiles
set verification_status = 'revoked', is_over_18 = true, age_band = '25-34',
  verified_at = tests.seed_time() - interval '40 days'
where id = pg_temp.made('revoked');
update public.verification_sessions set created_at = tests.seed_time() - interval '6 days'
where provider_session_id = 'vs_revoked';
insert into public.audit_log (actor_id, action, target_type, target_id, subject_id, reason, created_at)
values (tests.id('adm'), 'revoke_verification', 'user', pg_temp.made('revoked'), pg_temp.made('revoked'),
  'A report showed the ID check wasn''t theirs', tests.seed_time() - interval '5 days');

-- DB-VER-01: pia's only check, in processing, comes back verified.

select is(pg_temp.apply('sim_pia_1', 'verified', null, '25-34'), 'applied', 'DB-VER-01 a verified result is applied');
select results_eq(
  $$ select * from pg_temp.profile_of(tests.id('pia')) $$,
  $$ values ('verified', true, '25-34', tests.seed_time()) $$,
  'DB-VER-01 pia is verified, over 18, with her band and the time'
);
select results_eq(
  $$ select * from pg_temp.session_of('sim_pia_1') $$,
  $$ values ('verified', null::text, tests.seed_time()) $$,
  'DB-VER-01 her session records the result'
);
select results_eq(
  format($$ select event, private, payload - 'id' from realtime.messages where topic = 'user:%s' $$, tests.id('pia')),
  $$ values ('verification', true, '{}'::jsonb) $$,
  'DB-VER-01 one broadcast on her private channel, carrying nothing but the id Realtime gives each message'
);

-- DB-VER-03 and DB-VER-04: a verified session is final.

select is(pg_temp.apply('sim_pia_1', 'processing'), 'unchanged', 'DB-VER-03 processing after verified changes nothing');
select results_eq(
  $$ select (select verification_status from pg_temp.profile_of(tests.id('pia'))), (select status from pg_temp.session_of('sim_pia_1')) $$,
  $$ values ('verified', 'verified') $$,
  'DB-VER-03 pia and her session stay verified'
);

select tests.set_clock(tests.seed_time() + interval '1 minute');
insert into before values ('pia', pg_temp.snapshot());
select is(pg_temp.apply('sim_pia_1', 'verified', null, '25-34'), 'unchanged', 'DB-VER-04 the same result again changes nothing');
select is(pg_temp.snapshot(), (select snapshot from before where label = 'pia'),
  'DB-VER-04 nothing is written or broadcast a second time');
select tests.set_clock();

-- DB-VER-04 for a check still open: uma starts one. The verification function records the new
-- session as the provider made it, then applies it, which makes her pending.

select pg_temp.start(tests.id('uma'), 'vs_uma_1', interval '2 hours');
select is(pg_temp.apply('vs_uma_1', 'requires_input'), 'applied', 'DB-VER-04 a new check is applied');
select is((select verification_status from pg_temp.profile_of(tests.id('uma'))), 'pending', 'DB-VER-04 uma is pending');
insert into before values ('uma', pg_temp.snapshot());
select is(pg_temp.apply('vs_uma_1', 'requires_input'), 'unchanged', 'DB-VER-04 the same result again changes nothing');
select is(pg_temp.snapshot(), (select snapshot from before where label = 'uma'),
  'DB-VER-04 nothing is written or broadcast a second time');

-- DB-VER-07: checks that fail but can be retried.

select pg_temp.apply('vs_uma_1', 'processing');
select pg_temp.apply('vs_uma_1', 'requires_input', 'document_expired');
select results_eq(
  $$ select (select verification_status from pg_temp.profile_of(tests.id('uma'))), s.status, s.last_error_code from pg_temp.session_of('vs_uma_1') as s $$,
  $$ values ('requires_input', 'requires_input', 'document_expired') $$,
  'DB-VER-07 document_expired: uma needs to try again, and her session keeps the reason'
);
insert into before values ('uma reason', pg_temp.broadcasts(tests.id('uma'))::text);
select pg_temp.apply('vs_uma_1', 'requires_input', 'selfie_face_mismatch');
select results_eq(
  $$ select (select verification_status from pg_temp.profile_of(tests.id('uma'))), s.status, s.last_error_code from pg_temp.session_of('vs_uma_1') as s $$,
  $$ values ('requires_input', 'requires_input', 'selfie_face_mismatch') $$,
  'DB-VER-07 selfie_face_mismatch: the same, with that reason'
);
select is(pg_temp.broadcasts(tests.id('uma')), (select snapshot::bigint + 1 from before where label = 'uma reason'),
  'DB-VER-07 the new reason is broadcast once, though her status stays the same');
select pg_temp.apply('vs_uma_1', 'processing');
select is((select verification_status from pg_temp.profile_of(tests.id('uma'))), 'pending', 'DB-VER-07 her retry makes her pending');

-- DB-VER-02: uma starts a newer check, then the older one's result arrives.

select pg_temp.start(tests.id('uma'), 'vs_uma_2', interval '1 hour', id => 'e1000000-0000-4000-8000-000000000002');
insert into before values ('uma older', pg_temp.snapshot('vs_uma_1'));
select is(pg_temp.apply('vs_uma_1', 'verified', null, '18-24'), 'applied', 'DB-VER-02 an older session''s result is applied');
select is((select status from pg_temp.session_of('vs_uma_1')), 'verified', 'DB-VER-02 to that session');
select is(pg_temp.snapshot('vs_uma_1'), (select snapshot from before where label = 'uma older'),
  'DB-VER-02 and nothing else: not the profile, and nothing is broadcast');

-- Two checks started at the same moment: the larger id counts as the later, so only one is ever
-- the latest.
select pg_temp.start(tests.id('uma'), 'vs_uma_3', interval '1 hour', id => 'e1000000-0000-4000-8000-000000000003');
select pg_temp.apply('vs_uma_2', 'requires_input', 'document_expired');
select is((select verification_status from pg_temp.profile_of(tests.id('uma'))), 'pending',
  'DB-VER-02 of two sessions started together, the one with the smaller id doesn''t change the profile');

-- DB-VER-06: uma declines consent on her latest check.

select is(pg_temp.apply('vs_uma_3', 'requires_input', 'consent_declined'), 'applied', 'DB-VER-06 declining consent is applied');
select results_eq(
  $$ select * from pg_temp.profile_of(tests.id('uma')) $$,
  $$ values ('refused', false, null::text, null::timestamptz) $$,
  'DB-VER-06 uma is refused'
);
select is(pg_temp.apply('vs_uma_3', 'processing'), 'unchanged', 'DB-VER-06 the declined session never changes');
select pg_temp.start(tests.id('uma'), 'vs_uma_4', interval '10 minutes');
select is(pg_temp.apply('vs_uma_4', 'verified', null, '25-34'), 'applied', 'DB-VER-06 a new session''s result is recorded');
select results_eq(
  $$ select (select status from pg_temp.session_of('vs_uma_4')), p.* from pg_temp.profile_of(tests.id('uma')) as p $$,
  $$ values ('verified', 'refused', false, null::text, null::timestamptz) $$,
  'DB-VER-06 but she stays refused: it''s final'
);

-- A refusal is about the person, so it counts from an older check too.

select pg_temp.apply('vs_old_under_18', 'verified', null, 'under_18');
select pg_temp.apply('vs_old_consent', 'requires_input', 'consent_declined');
select pg_temp.apply('vs_old_supported_age', 'requires_input', 'under_supported_age');
select results_eq(
  $$ select m.name, p.verification_status, p.is_over_18, p.age_band
     from made_here as m, pg_temp.profile_of(m.id) as p
     where m.name like 'old%'
     order by m.name $$,
  $$ values ('old_consent', 'refused', false, null::text), ('old_supported_age', 'refused', false, null),
            ('old_under_18', 'refused', false, null) $$,
  'DB-VER-05 and DB-VER-06 an older check''s refusal, for any of the three reasons, refuses the person'
);

-- DB-VER-08: rex's verification was revoked 10 days before the seed's time.

select is(pg_temp.apply('sim_rex_1', 'verified', null, '25-34'), 'unchanged',
  'DB-VER-08 the session that was revoked never changes');
select pg_temp.start(tests.id('rex'), 'vs_rex_2', interval '11 days', 'processing');
select is(pg_temp.apply('vs_rex_2', 'verified', null, '25-34'), 'applied',
  'DB-VER-08 a result for a session started before the revocation is applied');
select results_eq(
  $$ select (select status from pg_temp.session_of('vs_rex_2')), (select verification_status from pg_temp.profile_of(tests.id('rex'))) $$,
  $$ values ('verified', 'revoked') $$,
  'DB-VER-08 to that session, while rex stays revoked'
);
select is(pg_temp.broadcasts(tests.id('rex')), 0::bigint, 'DB-VER-08 and nothing is broadcast');
select pg_temp.start(tests.id('rex'), 'vs_rex_3', interval '1 day');
select is(pg_temp.apply('vs_rex_3', 'requires_input'), 'applied', 'DB-VER-08 a check started after the revocation is applied');
select results_eq(
  $$ select * from pg_temp.profile_of(tests.id('rex')) $$,
  $$ values ('pending', true, '25-34', tests.seed_time() - interval '50 days') $$,
  'DB-VER-08 and makes rex pending, keeping the rest until a result'
);

select pg_temp.apply('vs_revoked', 'verified', null, 'under_18');
select results_eq(
  $$ select * from pg_temp.profile_of(pg_temp.made('revoked')) $$,
  $$ values ('refused', false, null::text, tests.seed_time() - interval '40 days') $$,
  'DB-VER-05 a refusal from a check started before a revocation refuses the person too, taking their band'
);

-- DB-VER-05: results showing the person is under 18.

select is(pg_temp.apply('vs_young', 'verified', null, 'under_18'), 'applied', 'DB-VER-05 an under-18 result is applied');
select results_eq(
  $$ select * from pg_temp.profile_of(pg_temp.made('young')) $$,
  $$ values ('refused', false, null::text, null::timestamptz) $$,
  'DB-VER-05 refused, not over 18, with no band'
);
select is((select status from pg_temp.session_of('vs_young')), 'verified', 'DB-VER-05 the session records the provider''s status');
select pg_temp.apply('vs_minor', 'requires_input', 'under_supported_age');
select results_eq(
  $$ select * from pg_temp.profile_of(pg_temp.made('minor')) $$,
  $$ values ('refused', false, null::text, null::timestamptz) $$,
  'DB-VER-05 so is one the provider refuses itself, as under its supported age'
);
select is(pg_temp.apply('sim_ref_1', 'verified', null, '25-34'), 'unchanged',
  'DB-VER-05 and that session never changes');
-- rex kept his band through the revocation; his new check shows he's under 18.
select pg_temp.apply('vs_rex_3', 'verified', null, 'under_18');
select results_eq(
  $$ select verification_status, is_over_18, age_band from pg_temp.profile_of(tests.id('rex')) $$,
  $$ values ('refused', false, null::text) $$,
  'DB-VER-05 someone who held a band loses it'
);

-- A verified check whose date of birth couldn't be read: the person checks again.

select is(pg_temp.apply('vs_blurred', 'verified', 'age_unreadable'), 'applied', 'an unreadable age is applied');
select results_eq(
  $$ select s.status, s.last_error_code, p.verification_status, p.is_over_18, p.age_band, pg_temp.broadcasts(pg_temp.made('blurred'))
     from pg_temp.session_of('vs_blurred') as s, pg_temp.profile_of(pg_temp.made('blurred')) as p $$,
  $$ values ('verified', 'age_unreadable', 'requires_input', false, null::text, 1::bigint) $$,
  'the session is verified with the reason; the person must try again, with no band, and is told once'
);
select is(pg_temp.apply('vs_blurred', 'verified', null, '25-34'), 'unchanged', 'and that session never changes');

-- A canceled check.

select is(pg_temp.apply('vs_quits', 'canceled'), 'applied', 'a canceled check is applied');
select is((select verification_status from pg_temp.profile_of(pg_temp.made('quits'))), 'unverified',
  'and makes the person unverified');
select is(pg_temp.apply('vs_quits', 'processing'), 'unchanged', 'a canceled session never changes');

-- A verified profile changes only through a revocation: hal's checks, newer and older than the
-- one that verified him, record their results on their sessions alone, refusals included.

select pg_temp.start(tests.id('hal'), 'vs_hal_2', interval '1 hour');
select is(pg_temp.apply('vs_hal_2', 'processing'), 'applied', 'a verified person''s newer check records its result');
select pg_temp.apply('vs_hal_2', 'requires_input', 'document_expired');
select pg_temp.apply('vs_hal_2', 'requires_input', 'consent_declined');
select pg_temp.start(tests.id('hal'), 'vs_hal_3', interval '30 minutes');
select pg_temp.apply('vs_hal_3', 'canceled');
select pg_temp.start(tests.id('hal'), 'vs_hal_old_1', interval '60 days', 'processing');
select pg_temp.apply('vs_hal_old_1', 'verified', null, 'under_18');
select pg_temp.start(tests.id('hal'), 'vs_hal_old_2', interval '60 days', 'processing');
select pg_temp.apply('vs_hal_old_2', 'requires_input', 'under_supported_age');
select results_eq(
  $$ select s.provider_session_id, s.status, s.last_error_code
     from public.verification_sessions as s
     where s.user_id = tests.id('hal') and s.provider_session_id <> 'sim_hal_1'
     order by s.provider_session_id $$,
  $$ values ('vs_hal_2', 'requires_input', 'consent_declined'), ('vs_hal_3', 'canceled', null::text),
            ('vs_hal_old_1', 'verified', null), ('vs_hal_old_2', 'requires_input', 'under_supported_age') $$,
  'each on its session'
);
select results_eq(
  $$ select p.*, pg_temp.broadcasts(tests.id('hal')) from pg_temp.profile_of(tests.id('hal')) as p $$,
  $$ values ('verified', true, '25-34', tests.seed_time() - interval '50 days', 0::bigint) $$,
  'while hal stays verified, with his band and time, and nothing is broadcast'
);

-- A suspension doesn't stop a result; a deleted account records nothing more.

select is(pg_temp.apply('vs_paused', 'verified', null, '35-44'), 'applied', 'a suspended account''s result is applied');
select results_eq(
  $$ select p.*, pg_temp.broadcasts(pg_temp.made('paused')) from pg_temp.profile_of(pg_temp.made('paused')) as p $$,
  $$ values ('verified', true, '35-44', tests.seed_time(), 1::bigint) $$,
  'to the profile, with a broadcast'
);
-- A revoked status with no revocation on record stays, whatever the session.
update public.profiles set verification_status = 'revoked' where id = pg_temp.made('paused');
select pg_temp.start(pg_temp.made('paused'), 'vs_paused_2', interval '1 minute');
select is(pg_temp.apply('vs_paused_2', 'requires_input'), 'unchanged',
  'a revoked status with no revocation on record changes through no session');

insert into before values ('gone', pg_temp.snapshot());
select is(pg_temp.apply('vs_gone', 'verified', null, '45-54'), 'unchanged', 'a deleted account''s result changes nothing');
select is(pg_temp.snapshot(), (select snapshot from before where label = 'gone'),
  'not even its session, so no band comes back after deletion, and nothing is broadcast');

-- DB-VER-09: a session Curio doesn't know.

insert into before values ('unknown', pg_temp.snapshot());
select is(pg_temp.apply('vs_unknown', 'verified', null, '25-34'), 'ignored', 'DB-VER-09 an unknown session is ignored');
select is(pg_temp.snapshot(), (select snapshot from before where label = 'unknown'), 'DB-VER-09 and nothing changes');

-- Results that don't make sense are refused before anything is looked up.

select is(
  pg_temp.refusal('{"status": "verified", "last_error_code": null}'),
  'PT422 INVALID_INPUT {"age_band": "required"}',
  'a verified result without a band is refused'
);
select is(
  pg_temp.refusal('{"status": "verified", "last_error_code": "document_expired"}'),
  'PT422 INVALID_INPUT {"age_band": "required"}',
  'unless its age couldn''t be read'
);
select is(
  pg_temp.refusal('{"status": "verified", "age_band": "25-34", "last_error_code": "age_unreadable"}'),
  'PT422 INVALID_INPUT {"last_error_code": "invalid"}',
  'a verified result with a band has no error code'
);
select is(
  pg_temp.refusal('{"status": "verified", "age_band": "17"}'),
  'PT422 INVALID_INPUT {"age_band": "invalid"}',
  'a band that isn''t one of the six is refused'
);
select is(
  pg_temp.refusal('{"status": "expired"}'),
  'PT422 INVALID_INPUT {"status": "invalid"}',
  'so is a status the provider doesn''t have'
);
select is(
  pg_temp.refusal('{"last_error_code": "consent_declined"}'),
  'PT422 INVALID_INPUT {"status": "required"}',
  'and a result without a status'
);
select is(
  pg_temp.refusal(null),
  'PT422 INVALID_INPUT {"status": "required"}',
  'or no result at all'
);
select is(
  pg_temp.refusal('{"status": "requires_input", "last_error_code": {"code": "document_expired"}}'),
  'PT422 INVALID_INPUT {"last_error_code": "invalid"}',
  'and an error code that isn''t text'
);

-- No client can call it.
select tests.act_as('vic');
select throws_ok(
  $$ select private.apply_verification_result('sim_vic_1', '{"status": "verified", "age_band": "18-24"}') $$,
  '42501', null, 'a signed-in user can''t apply a result'
);

-- DB-RLS-07: vic reads his own sessions, and writes none.

select results_eq(
  'select provider_session_id from public.verification_sessions',
  $$ values ('sim_vic_1') $$,
  'DB-RLS-07 vic reads his own sessions and nobody else''s'
);
select throws_ok(
  format($$ insert into public.verification_sessions (user_id, provider, provider_session_id, status)
            values (%L, 'stripe', 'vs_forged', 'verified') $$, tests.id('vic')),
  '42501', null, 'DB-RLS-07 he can''t add one'
);
select throws_ok(
  $$ update public.verification_sessions set status = 'verified', last_error_code = null $$,
  '42501', null, 'DB-RLS-07 nor change one, even his own'
);
select throws_ok(
  'delete from public.verification_sessions',
  '42501', null, 'DB-RLS-07 nor delete one'
);

-- DB-RLS-31: each person's user:<id> channel is theirs alone, to receive on.

select is_empty(
  format($$ select id from realtime.messages where topic = 'user:%s' $$, tests.id('pia')),
  'DB-RLS-31 vic can''t read pia''s broadcasts'
);
select tests.stop_acting();
select is(pg_temp.channel('vic', 'user:' || tests.id('hal')), array[false, false],
  'DB-RLS-31 vic can''t join hal''s channel, to receive or send');
select is(pg_temp.channel('vic', 'user:' || tests.id('vic')), array[true, false],
  'DB-RLS-31 he can join his own to receive, but not send on it');
select is(pg_temp.channel('anon', 'user:' || tests.id('vic')), array[false, false],
  'DB-RLS-31 nobody signed out can join a user channel');

select * from finish();
rollback;
