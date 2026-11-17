-- DB-SCH-10: no sign-in account stores a password or is anonymous (open question 3, ADR-010).
-- Supabase Auth writes auth.users as its own role, which a test can't become, so this writes as
-- the migrations' role and checks in the catalogue what makes the real path work: the function
-- runs as its owner. The journeys in apps/web/e2e check it through the local Auth API: a sign-up by
-- code works, and a password given through signup can't be used to sign in.
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

-- A bcrypt hash, as Auth stores a password: one someone chose through signup, or the random one
-- Auth gives an account it makes for an emailed code.
insert into auth.users (id, email, encrypted_password) values
  ('11111111-1111-4111-8111-111111111111', 'new@example.com',
   '$2a$10$abcdefghijklmnopqrstuuJ0Zq7m1Gq9Qx2n3l4k5j6h7g8f9e0d1');

select is(
  (select encrypted_password from auth.users where id = '11111111-1111-4111-8111-111111111111'),
  '',
  'DB-SCH-10 a new account is made, and its password is never stored'
);

select lives_ok(
  $$update auth.users set encrypted_password = '$2a$10$abcdefghijklmnopqrstuuJ0Zq7m1Gq9Qx2n3l4k5j6h7g8f9e0d1'
    where id = '11111111-1111-4111-8111-111111111111'$$,
  'DB-SCH-10 giving an existing account a password goes through, as Auth''s updateUser does'
);

select is(
  (select encrypted_password from auth.users where id = '11111111-1111-4111-8111-111111111111'),
  '',
  'DB-SCH-10 and the password still isn''t stored'
);

select throws_ok(
  $$insert into auth.users (id, is_anonymous) values ('22222222-2222-4222-8222-222222222222', true)$$,
  'PT403', 'NOT_ALLOWED',
  'DB-SCH-10 a new anonymous account is refused'
);

select throws_ok(
  $$update auth.users set is_anonymous = true where id = '11111111-1111-4111-8111-111111111111'$$,
  'PT403', 'NOT_ALLOWED',
  'DB-SCH-10 making an existing account anonymous is refused'
);

-- Signing in updates the account's other columns, which the check leaves alone.
select lives_ok(
  $$update auth.users set email_confirmed_at = now(), last_sign_in_at = now()
    where id = '11111111-1111-4111-8111-111111111111'$$,
  'DB-SCH-10 signing in still updates the account'
);

select is(
  (select p.prosecdef from pg_proc p
   join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'private' and p.proname = 'no_passwords'),
  true,
  'DB-SCH-10 the check runs as its owner, so it works when Auth writes as its own role'
);

select * from finish();
rollback;
