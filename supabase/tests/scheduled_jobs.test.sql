-- The hourly job that calls the verification function's /reconcile with the cron key (T22, DB-JOB-11).
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

select results_eq(
  $$ select schedule, command, username from cron.job where jobname = 'reconcile-verification' $$,
  $$ values ('0 * * * *'::text, 'select private.call_scheduled_function(''verification/reconcile'')'::text, 'postgres'::text) $$,
  'DB-JOB-11 the reconcile job calls /reconcile every hour, as the database owner'
);

-- Whatever this database's Vault holds, the cases below set it themselves; the transaction
-- rolls back.
delete from vault.secrets where name in ('project_url', 'cron_key');

select is(
  private.call_scheduled_function('verification/reconcile'),
  null,
  'DB-JOB-11 with no address or key in Vault, as on the local stack, the job sends nothing'
);

select vault.create_secret('https://project.example/', 'project_url');

select is(
  private.call_scheduled_function('verification/reconcile'),
  null,
  'DB-JOB-11 with the address but no key, the job sends nothing'
);

select is(
  (select count(*)::integer from net.http_request_queue where url like 'https://project.example/%'),
  0,
  'DB-JOB-11 nothing was queued without the key'
);

select vault.create_secret('a-cron-key-of-at-least-32-characters', 'cron_key');

select isnt(
  private.call_scheduled_function('verification/reconcile'),
  null,
  'DB-JOB-11 with both in Vault, the job queues a request'
);

select results_eq(
  $$
    select method::text, url, headers ->> 'Authorization', timeout_milliseconds
    from net.http_request_queue
    where url like 'https://project.example/%'
  $$,
  $$
    values ('POST'::text, 'https://project.example/functions/v1/verification/reconcile'::text,
      'Bearer a-cron-key-of-at-least-32-characters'::text, 120000)
  $$,
  'DB-JOB-11 the request is a POST to /reconcile with the cron key as its bearer token'
);

select * from finish();
rollback;
