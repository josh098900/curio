-- Hostel applications (T36): apply_hostel(), the applicant's own list, and who reads hostels and their
-- staff. No client role can write either table, so apply_hostel is the only way in (DB-RLS-25).

-- A point as the clients write one: {"lat": 38.7114, "lng": -9.13}.
create function private.lat_lng(point extensions.geography) returns jsonb
  language sql immutable
begin atomic
  select pg_catalog.jsonb_build_object(
    'lat', extensions.st_y(point::extensions.geometry), 'lng', extensions.st_x(point::extensions.geometry)
  );
end;

-- apply_hostel checks the time zone itself, and nothing else writes hostels. A CHECK that reads the
-- server's list of zones could start refusing stored rows if that list changed.
alter table public.hostels drop constraint hostels_timezone_check;

-- Everyone sees an approved hostel's name, so it refuses the hidden characters a title does. The
-- website and email had a format and no limit.
alter table public.hostels
  drop constraint hostels_name_check,
  add constraint hostels_name_check check (
    private.trimmed_length(name) between 2 and 100
    and name is nfc normalized
    and private.has_no_hidden_characters(name)
  ),
  drop constraint hostels_website_check,
  add constraint hostels_website_check check (
    private.trimmed_length(website) <= 200 and website ~ '^https://[A-Za-z0-9.-]+(:[0-9]+)?([/?#]\S*)?$'
  ),
  drop constraint hostels_contact_email_check,
  add constraint hostels_contact_email_check check (
    private.trimmed_length(contact_email) <= 254 and contact_email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'
  );

-- An application to register a hostel, for an admin to review (FR-HOS-01).
--   details: {name, address, city, country, location, timezone, website, contact_email, contact_phone,
--     applicant_role}, with location as {lat, lng}; website and contact_phone are optional.
-- Checks, in order, stopping at the first that fails: not suspended; verified and over 18; nothing else
-- of theirs pending; and valid fields, naming the first that fails. The pending application's own
-- details give it back unchanged, so a retry of a call whose answer was lost is safe.
create function public.apply_hostel(details jsonb) returns public.hostels
  language plpgsql security definer
  set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  profile public.profiles;
  pending public.hostels;
  application public.hostels;
  problem jsonb;
  name_rule text := private.text_rule(details -> 'name', 2, 100, true);
  address_rule text := private.text_rule(details -> 'address', 5, 200, false);
  city_rule text := private.text_rule(details -> 'city', 1, 100, false);
  website_rule text := private.text_rule(details -> 'website', 0, 200, false);
  email_rule text := private.text_rule(details -> 'contact_email', 1, 254, false);
  role_rule text := private.text_rule(details -> 'applicant_role', 2, 60, false);
  failed_table text;
  failed_constraint text;
  failed_column text;
begin
  -- Locked, so one person's calls take turns, the second finding what the first wrote, and a
  -- suspension or revocation landing now waits for this call or is seen by it.
  select * into profile from public.profiles as p where p.id = caller for no key update;
  -- No profile, or an account being deleted, whose token can outlive it by a few minutes.
  if not found or profile.account_status = 'deleted' then
    perform private.raise_error('NOT_ALLOWED');
  end if;
  if profile.account_status = 'suspended' then
    perform private.raise_error('SUSPENDED');
  end if;
  if profile.verification_status <> 'verified' or not profile.is_over_18 then
    perform private.raise_error('NOT_VERIFIED');
  end if;

  -- The text as it would be stored.
  application.name := private.stored_text(details ->> 'name');
  application.address := private.stored_text(details ->> 'address');
  application.city := private.stored_text(details ->> 'city');
  application.country := details ->> 'country';
  application.timezone := details ->> 'timezone';
  application.website := nullif(private.stored_text(details ->> 'website'), '');
  application.contact_email := private.stored_text(details ->> 'contact_email');
  application.contact_phone := nullif(private.stored_text(details ->> 'contact_phone'), '');
  application.applicant_role := private.stored_text(details ->> 'applicant_role');

  select * into pending from public.hostels as h where h.applied_by = caller and h.status = 'pending';
  if found then
    if (pending.name, pending.address, pending.city, pending.country, pending.timezone, pending.website,
        pending.contact_email, pending.contact_phone, pending.applicant_role, private.lat_lng(pending.location))
      is distinct from
      (application.name, application.address, application.city, application.country, application.timezone,
       application.website, application.contact_email, application.contact_phone, application.applicant_role,
       details -> 'location')
    then
      perform private.raise_error('NOT_ALLOWED');
    end if;
    return pending;
  end if;

  -- Each branch runs only once those before it have passed, so a cast never meets the wrong type.
  -- The three formats are the table's own CHECKs.
  if name_rule is not null then
    problem := pg_catalog.jsonb_build_object('name', name_rule);
  elsif address_rule is not null then
    problem := pg_catalog.jsonb_build_object('address', address_rule);
  elsif city_rule is not null then
    problem := pg_catalog.jsonb_build_object('city', city_rule);
  elsif coalesce(application.country, '') = '' then
    problem := '{"country": "required"}';
  elsif not private.is_country_code(application.country) then
    problem := '{"country": "invalid"}';
  elsif coalesce(pg_catalog.jsonb_typeof(details -> 'location'), 'null') = 'null' then
    problem := '{"location": "required"}';
  -- A number too small or too large for a double, such as 1e-400, isn't a coordinate.
  elsif pg_catalog.jsonb_typeof(details -> 'location' -> 'lat') is distinct from 'number'
    or pg_catalog.jsonb_typeof(details -> 'location' -> 'lng') is distinct from 'number'
    or not pg_catalog.pg_input_is_valid(details -> 'location' ->> 'lat', 'float8')
    or not pg_catalog.pg_input_is_valid(details -> 'location' ->> 'lng', 'float8') then
    problem := '{"location": "invalid"}';
  elsif (details -> 'location' ->> 'lat')::float8 not between -90 and 90
    or (details -> 'location' ->> 'lng')::float8 not between -180 and 180 then
    problem := '{"location": "invalid"}';
  elsif coalesce(application.timezone, '') = '' then
    problem := '{"timezone": "required"}';
  elsif not private.is_time_zone(application.timezone) then
    problem := '{"timezone": "invalid"}';
  elsif website_rule is not null then
    problem := pg_catalog.jsonb_build_object('website', website_rule);
  elsif application.website !~ '^https://[A-Za-z0-9.-]+(:[0-9]+)?([/?#]\S*)?$' then
    problem := '{"website": "invalid"}';
  elsif email_rule is not null then
    problem := pg_catalog.jsonb_build_object('contact_email', email_rule);
  elsif application.contact_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
    problem := '{"contact_email": "invalid"}';
  elsif application.contact_phone !~ '^\+[1-9]( ?[0-9]){6,14}$' then
    problem := '{"contact_phone": "invalid"}';
  elsif role_rule is not null then
    problem := pg_catalog.jsonb_build_object('applicant_role', role_rule);
  end if;
  if problem is not null then
    perform private.raise_error('INVALID_INPUT', problem);
  end if;

  insert into public.hostels (name, address, city, country, location, timezone, website, contact_email,
                              contact_phone, applicant_role, applied_by)
  values (
    application.name, application.address, application.city, application.country,
    extensions.st_setsrid(
      extensions.st_makepoint((details -> 'location' ->> 'lng')::float8, (details -> 'location' ->> 'lat')::float8),
      4326
    )::extensions.geography,
    application.timezone, application.website, application.contact_email, application.contact_phone,
    application.applicant_role, caller
  )
  returning * into application;

  insert into private.outbox_events (type, payload)
  values ('hostel_applied', pg_catalog.jsonb_build_object('hostel_id', application.id));

  return application;
exception
  when check_violation or not_null_violation then
    get stacked diagnostics
      failed_table = table_name, failed_constraint = constraint_name, failed_column = column_name;
    perform private.raise_constraint_error(failed_table, failed_constraint, failed_column);
end;
$$;

grant execute on function public.apply_hostel(jsonb) to authenticated;

-- The caller's own applications, newest first, with every column. Security definer, because the
-- contact and applicant details are left out of what the hostels table lets anyone read. location is
-- {lat, lng}, as apply_hostel takes it, so a rejected application can be sent again.
create function public.my_hostel_applications()
  returns table (
    id uuid, name text, address text, city text, country text, location jsonb, timezone text, website text,
    contact_email text, contact_phone text, applicant_role text, status text, applied_by uuid,
    reviewed_at timestamptz, created_at timestamptz
  )
  language sql stable security definer
  set search_path = ''
begin atomic
  select h.id, h.name, h.address, h.city, h.country, private.lat_lng(h.location), h.timezone, h.website,
    h.contact_email, h.contact_phone, h.applicant_role, h.status, h.applied_by, h.reviewed_at, h.created_at
  from public.hostels as h
  where h.applied_by = (select auth.uid())
  order by h.created_at desc;
end;

grant execute on function public.my_hostel_applications() to authenticated;

-- Approved hostels are for everyone signed in, and an application for its applicant.
create policy hostels_select on public.hostels
  for select to authenticated
  using (status = 'approved' or applied_by = (select auth.uid()));

-- Not the contact and applicant details, or when they applied and were reviewed.
grant select (id, name, address, city, country, location, timezone, website, status)
  on public.hostels to authenticated;

-- A hostel's only staff account is its owner's, so their own row is all of its staff.
create policy hostel_staff_select on public.hostel_staff
  for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));

grant select on public.hostel_staff to authenticated;
