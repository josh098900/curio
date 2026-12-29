-- The hourly clean-up (T37): deletes personal data once it has been kept as long as the privacy
-- notice says.

-- An error rolls back the whole run and shows in cron.job_run_details. The next hour tries again.
create function private.delete_expired_data() returns void
  language plpgsql security definer
  set search_path = ''
as $$
begin
  -- Sign-ups never confirmed, 24 hours after the last code was sent. last_sign_in_at is a second
  -- guard, since this deletes accounts. They go first because deleting one locks its profile, and
  -- every function locks profiles before anything else.
  delete from auth.users
  where email_confirmed_at is null
    and last_sign_in_at is null
    and confirmation_sent_at <= private.now() - interval '24 hours';

  -- Supabase Auth's own log holds email addresses and names, and outlives the accounts. Nothing
  -- else deletes from it.
  delete from auth.audit_log_entries
  where created_at <= private.now() - interval '24 hours';

  -- Exact meeting points, 24 hours after the activity's end, cancelled or not.
  delete from public.activity_locations as l
  using public.activities as a
  where a.id = l.activity_id
    and a.ends_at <= private.now() - interval '24 hours';

  -- Messages, 30 days after the activity's end.
  delete from public.messages as m
  using public.activities as a
  where a.id = m.activity_id
    and a.ends_at <= private.now() - interval '30 days';

  delete from public.notifications
  where created_at <= private.now() - interval '90 days';

  -- Stays, once the check-out date is over where the hostel is.
  delete from public.stays as s
  using public.hostels as h
  where h.id = s.hostel_id
    and s.check_out < (private.now() at time zone h.timezone)::date;

  -- An event is sent within minutes of available_at. A failed one stays for an admin to retry.
  delete from private.outbox_events
  where status = 'sent'
    and available_at <= private.now() - interval '7 days';

  delete from private.webhook_events
  where received_at <= private.now() - interval '30 days';
end;
$$;

select cron.schedule(
  'delete-expired-data',
  '0 * * * *',
  $$select private.delete_expired_data()$$
);
