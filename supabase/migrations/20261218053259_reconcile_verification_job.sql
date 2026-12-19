-- The hourly job that calls the verification function's /reconcile (T22), which re-reads open ID
-- checks that haven't changed for an hour, so a webhook that never arrived can't leave someone
-- waiting.

-- pg_cron keeps its jobs in its own cron schema and installs only into pg_catalog; pg_net keeps
-- its queue and functions in its own net schema. Neither puts anything in public or private.
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

-- Calls one of Curio's Edge Functions with the cron key, as the bearer token the function checks.
-- pg_net sends the request once this transaction commits. The project's address and the key come
-- from Vault (project_url and cron_key), so neither is in a migration. On a database without them,
-- as the local stack is, it sends nothing and returns null. Only the owner can run this function,
-- and pg_cron runs each job as the role that scheduled it.
--
-- pg_net grants PUBLIC usage on its schema and write access to its queue, and the key sits in that
-- queue until the request is sent, so any role that can log in to the database can read it or add
-- requests there. No client reaches the net schema through the Data API, and the key opens only the
-- scheduled routes, with no database power of its own: a platform limit, accepted.
create function private.call_scheduled_function(function_path text) returns bigint
  language plpgsql security definer
  set search_path = ''
as $$
declare
  project_url text;
  cron_key text;
begin
  select s.decrypted_secret into project_url
  from vault.decrypted_secrets as s
  where s.name = 'project_url';
  select s.decrypted_secret into cron_key
  from vault.decrypted_secrets as s
  where s.name = 'cron_key';
  if project_url is null or cron_key is null then
    return null;
  end if;
  -- Two minutes, within a function's time limit: /reconcile re-reads each session from Stripe.
  return net.http_post(
    url := pg_catalog.rtrim(project_url, '/') || '/functions/v1/' || function_path,
    body := '{}'::jsonb,
    headers := pg_catalog.jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || cron_key
    ),
    timeout_milliseconds := 120000
  );
end;
$$;

select cron.schedule(
  'reconcile-verification',
  '0 * * * *',
  $$select private.call_scheduled_function('verification/reconcile')$$
);
