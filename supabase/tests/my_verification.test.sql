-- The caller's own ID check (T24): public.my_verification() says where it stands, why, and how many
-- tries are left, which the Verify my ID page shows.
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

select tests.set_clock();

-- What my_verification() gives the person acting, as one line: status, checking, reason.
create function pg_temp.seen() returns text
  language sql
as $$
  select concat_ws(' ', m.status, case when m.checking then 'checking' end, m.reason)
  from public.my_verification() as m;
$$;

-- A new latest check for someone, started now, as it stands.
create function pg_temp.check_as(person uuid, status text, error_code text default null) returns void
  language sql
as $$
  insert into public.verification_sessions
    (user_id, provider, provider_session_id, status, last_error_code, created_at)
  values (person, 'simulated', 'vs_' || replace(gen_random_uuid()::text, '-', ''), status, error_code, private.now());
$$;

grant execute on all functions in schema pg_temp to authenticated;

-- DB-VER-10: where the caller's check stands, and why.

select tests.act_as('uma');
select is(pg_temp.seen(), 'unverified', 'DB-VER-10 uma, who hasn''t started, has no reason');
select tests.act_as('pia');
select is(pg_temp.seen(), 'pending checking', 'DB-VER-10 pia''s check is being looked at');
select tests.act_as('vic');
select is(pg_temp.seen(), 'verified', 'DB-VER-10 vic is verified');
select tests.act_as('rex');
select is(pg_temp.seen(), 'revoked', 'DB-VER-10 rex''s verification was revoked');

select tests.stop_acting();
update public.profiles set verification_status = 'pending' where id = tests.id('uma');
select pg_temp.check_as(tests.id('uma'), 'requires_input');
select tests.act_as('uma');
select is(pg_temp.seen(), 'pending', 'DB-VER-10 a check started and not yet submitted isn''t being looked at');

select tests.stop_acting();
select tests.set_clock(tests.seed_time() + interval '1 minute');
update public.profiles set verification_status = 'requires_input' where id = tests.id('uma');
select pg_temp.check_as(tests.id('uma'), 'requires_input', 'document_expired');
select tests.act_as('uma');
select is(pg_temp.seen(), 'requires_input document_expired', 'DB-VER-10 a failed check gives its reason, from the latest check');

select tests.stop_acting();
select tests.set_clock(tests.seed_time() + interval '2 minutes');
select pg_temp.check_as(tests.id('uma'), 'verified', 'age_unreadable');
select tests.act_as('uma');
select is(pg_temp.seen(), 'requires_input age_unreadable', 'DB-VER-10 a check whose date of birth couldn''t be read says so');

-- Revoked while a newer check is still running: no new one can start until it ends.
select tests.stop_acting();
select pg_temp.check_as(tests.id('rex'), 'processing');
select tests.act_as('rex');
select is(pg_temp.seen(), 'revoked checking', 'DB-VER-10 a revoked person''s running check shows');

-- DB-VER-11: a refusal says which it was, whichever of their own checks it came from.

select tests.stop_acting();
select pg_temp.check_as(tests.id('uma'), 'requires_input', 'consent_declined');
select tests.act_as('ref');
select is(pg_temp.seen(), 'refused under_18', 'DB-VER-11 ref, under the supported age, though someone else declined');
select tests.stop_acting();
delete from public.verification_sessions where user_id = tests.id('ref');
select pg_temp.check_as(tests.id('ref'), 'verified');
select tests.act_as('ref');
select is(pg_temp.seen(), 'refused under_18', 'DB-VER-11 under 18 by the date of birth, which leaves no error code');
select tests.stop_acting();
select tests.set_clock(tests.seed_time() + interval '3 minutes');
select pg_temp.check_as(tests.id('ref'), 'requires_input', 'consent_declined');
select tests.set_clock(tests.seed_time() + interval '4 minutes');
select pg_temp.check_as(tests.id('ref'), 'processing');
select tests.act_as('ref');
select is(pg_temp.seen(), 'refused consent_declined', 'DB-VER-11 consent declined in an older check, and nothing is being looked at');

-- DB-VER-12: the tries left are the ones the rate limiter would give. uma's claims, with the owner's
-- role, so her bucket can be set between calls.

select tests.stop_acting();
select tests.set_clock();
select set_config('request.jwt.claims', json_build_object('sub', tests.id('uma'), 'role', 'authenticated')::text, true);

create function pg_temp.bucket(tokens integer, last_refill interval) returns void
  language sql
as $$
  insert into private.rate_limit_buckets (user_id, action, tokens, refilled_at)
  values (tests.id('uma'), 'verify', tokens, private.now() - last_refill)
  on conflict on constraint rate_limit_buckets_pkey
  do update set tokens = excluded.tokens, refilled_at = excluded.refilled_at;
$$;

select results_eq(
  $$ select tries_left, next_try_at from public.my_verification() $$,
  $$ values (3, null::timestamptz) $$,
  'DB-VER-12 someone who has never started has three tries, and none to wait for'
);
select private.consume_rate_limit(tests.id('uma'), 'verify');
select results_eq(
  $$ select tries_left, next_try_at from public.my_verification() $$,
  $$ values (2, tests.seed_time() + interval '8 hours') $$,
  'DB-VER-12 a start leaves two, and the third comes back in 8 hours'
);
select pg_temp.bucket(0, interval '2 hours');
select results_eq(
  $$ select tries_left, next_try_at from public.my_verification() $$,
  $$ values (0, tests.seed_time() + interval '6 hours') $$,
  'DB-VER-12 none left two hours after the last came back: the next is in 6 hours'
);
select pg_temp.bucket(0, interval '9 hours');
select results_eq(
  $$ select tries_left, next_try_at from public.my_verification() $$,
  $$ values (1, tests.seed_time() + interval '7 hours') $$,
  'DB-VER-12 one has come back, and the hour left over counts towards the next'
);

create function pg_temp.disagreements() returns setof text
  language plpgsql
as $$
declare
  stored integer;
  waited interval;
  shown integer;
  allowed integer;
begin
  for stored in 0..4 loop
    foreach waited in array array[
      '-1 hour', '0', '1 minute', '7 hours 59 minutes 59 seconds', '8 hours', '15 hours 59 minutes',
      '16 hours', '23 hours 59 minutes', '24 hours', '3 days'
    ]::interval[] loop
      perform pg_temp.bucket(stored, waited);
      select m.tries_left into shown from public.my_verification() as m;
      allowed := 0;
      begin
        loop
          perform private.consume_rate_limit(tests.id('uma'), 'verify');
          allowed := allowed + 1;
        end loop;
      exception when sqlstate 'PT429' then
        null;
      end;
      if shown is distinct from allowed then
        return next format('%s stored, %s ago: shows %s, allows %s', stored, waited, shown, allowed);
      end if;
    end loop;
  end loop;
end;
$$;

select is_empty(
  'select pg_temp.disagreements()',
  'DB-VER-12 whatever is stored and however long ago, the tries shown are the starts the limiter allows'
);

-- DB-VER-13: only the caller's own, and only signed in.

select pg_temp.bucket(0, interval '2 hours');
select tests.act_as('vic');
select is((select m.tries_left from public.my_verification() as m), 3, 'DB-VER-13 vic sees his own tries, not uma''s');
select tests.act_as('sam');
select is(pg_temp.seen(), 'verified', 'DB-VER-13 sam, suspended, can still read his own');
select tests.act_as('anon');
select throws_ok('select public.my_verification()', '42501', null, 'DB-VER-13 anon can''t call it');
select tests.stop_acting();
select set_config('request.jwt.claims', '{"sub": "c0000000-0000-4000-8000-00000000dead", "role": "authenticated"}', true);
select throws_ok('select public.my_verification()', 'PT403', 'NOT_ALLOWED', 'DB-VER-13 a caller with no profile is refused');

select * from finish();
rollback;
