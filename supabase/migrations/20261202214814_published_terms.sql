-- The published terms of use and privacy notice, version 1 (T19), in place of onboarding's
-- placeholder. complete_onboarding accepts only this version from now on. Anyone onboarded under
-- the placeholder keeps their profile: only the developer's own account and the test accounts
-- could have accepted it. packages/contracts' TERMS_VERSION matches, which a test there checks.
--
-- Stable rather than immutable, as it was: its answer changes from one migration to the next, and
-- an immutable function's answer may be kept in a session's cached plan.
--
-- The one exception to "work with the app that's live": between this migration and the app's
-- deploy, a minute or two, the live app still sends the placeholder, which is refused, and S08
-- shows "The terms have changed". Only the developer and the test accounts can sign up yet.
create or replace function private.current_terms_version() returns text
  language sql stable
begin atomic
  select '1';
end;
