-- No passwords and no anonymous accounts (open question 3; ADR-010; DB-SCH-10). Curio signs people
-- in with Google or an emailed one-time code. Supabase has no setting that turns passwords off
-- while keeping codes, so anyone holding the publishable key could give an account a password
-- through Auth's signup or updateUser. An anonymous account would get the authenticated role, which
-- runs every RPC function.
--
-- So the database never stores a password: whatever Auth writes to encrypted_password is blanked,
-- and an account with no password can't sign in with one. A password isn't refused outright,
-- because Auth gives every account it makes for an emailed code a random password nobody knows
-- (decided on 17 November 2026, after T17 found this). An anonymous account is refused.
--
-- Auth writes auth.users as its own role, which can't use the private schema, so the function is
-- security definer, as the sign-up trigger is. A trigger needs no execute grant, so no role gets
-- one (DB-SCH-02).
create function private.no_passwords() returns trigger
  language plpgsql security definer
  set search_path = ''
as $$
begin
  if coalesce(new.is_anonymous, false) then
    perform private.raise_error('NOT_ALLOWED');
  end if;
  new.encrypted_password := '';
  return new;
end;
$$;

create trigger no_passwords
  before insert or update of encrypted_password, is_anonymous on auth.users
  for each row execute function private.no_passwords();

-- Accounts made before this migration lose the passwords Auth gave them, so none is stored from
-- here on. The trigger blanks each one, and would refuse an anonymous account.
update auth.users set encrypted_password = '' where coalesce(encrypted_password, '') <> '';
