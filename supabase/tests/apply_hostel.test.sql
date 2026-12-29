-- apply_hostel (T36): the checks in order (suspension, verified and over 18, nothing else pending, then
-- valid fields), the application stored as pending, and one event for the admin. Uses the seed cast,
-- with the clock pinned to the seed's time, Sunday 10 January 2027, 12:00 UTC.
begin;
create extension if not exists pgtap with schema extensions;
select plan(85);

select tests.set_clock();

-- Valid details, with keys changed or left out.
create function pg_temp.details(changes jsonb default '{}', without text default '') returns jsonb
  language sql
as $$
  select (jsonb_build_object(
    'name', 'Alfama Rest', 'address', 'Rua do Teste 7', 'city', 'Lisbon', 'country', 'PT',
    'location', '{"lat": 38.7114, "lng": -9.13}'::jsonb, 'timezone', 'Europe/Lisbon',
    'website', 'https://alfama-rest.curio.test', 'contact_email', 'desk@alfama-rest.curio.test',
    'contact_phone', '+351 21 000 0000', 'applicant_role', 'Manager'
  ) - without) || changes;
$$;

-- Calls apply_hostel as the current fixture, as a request to the Data API would: 'applied', or the
-- error's code with any field details, such as 'INVALID_INPUT {"name": "too_short"}'. A refusal
-- rolls back everything the call wrote.
create function pg_temp.try_apply(details jsonb default pg_temp.details()) returns text
  language plpgsql
as $$
declare
  error_message text;
  error_detail text;
begin
  perform public.apply_hostel(try_apply.details);
  return 'applied';
exception when others then
  get stacked diagnostics error_message = message_text, error_detail = pg_exception_detail;
  return error_message || coalesce(' ' || nullif(error_detail, ''), '');
end;
$$;

create function pg_temp.applications(person text) returns integer
  language sql
  as $$ select count(*)::integer from public.hostels where applied_by = tests.id(person) $$;

create function pg_temp.events() returns integer
  language sql
  as $$ select count(*)::integer from private.outbox_events where type = 'hostel_applied' $$;

grant execute on all functions in schema pg_temp to authenticated;

-- DB-HOS-01: vic applies. The name holds a decomposed é, so it's stored in NFC form.

select tests.act_as('vic');
select row_eq(
  $$
    select name, address, city, country, extensions.st_astext(location), timezone, website, contact_email,
      contact_phone, applicant_role, status, applied_by, reviewed_at
    from public.apply_hostel(pg_temp.details(jsonb_build_object(
      'name', '  Cafe' || U&'\0301' || ' Rest  ', 'website', '   ', 'contact_phone', null)))
  $$,
  row('Caf' || U&'\00e9' || ' Rest', 'Rua do Teste 7'::text, 'Lisbon'::text, 'PT'::text,
      'POINT(-9.13 38.7114)'::text, 'Europe/Lisbon'::text, null::text, 'desk@alfama-rest.curio.test'::text,
      null::text, 'Manager'::text, 'pending'::text, tests.id('vic'), null::timestamptz),
  'DB-HOS-01 vic applies, and gets the pending application back as stored: trimmed, in NFC form, blanks as none'
);
select tests.stop_acting();
select is(
  (select payload from private.outbox_events where type = 'hostel_applied'),
  (select jsonb_build_object('hostel_id', id) from public.hostels where applied_by = tests.id('vic')),
  'DB-HOS-01 one event tells the admin, with only the application''s id'
);
select is_empty(
  $$ select 1 from public.hostel_staff where user_id = tests.id('vic') $$,
  'DB-HOS-01 applying doesn''t make vic the hostel''s staff'
);

-- DB-HOS-03: one application at a time, whatever the second one holds.

select tests.act_as('vic');
select is(pg_temp.try_apply(), 'NOT_ALLOWED', 'DB-HOS-03 vic can''t apply for another hostel while one is pending');
select is(
  pg_temp.try_apply(pg_temp.details('{"name": "a"}')), 'NOT_ALLOWED',
  'DB-HOS-03 which is checked before the fields'
);
select tests.act_as('bea');
select is(pg_temp.try_apply(), 'NOT_ALLOWED', 'DB-HOS-03 nor can bea, while H2 is pending');
select tests.stop_acting();
select is(pg_temp.applications('vic') + pg_temp.applications('bea'), 2, 'DB-HOS-03 neither has a second one');
select is(pg_temp.events(), 1, 'DB-HOS-03 and neither refusal wrote an event');

update public.hostels set status = 'rejected', reviewed_at = private.now() where id = tests.id('H2');
select tests.act_as('bea');
select is(pg_temp.try_apply(), 'applied', 'DB-HOS-03 bea can apply again once H2 has been rejected');
select tests.act_as('sta');
select is(pg_temp.try_apply(), 'applied', 'DB-HOS-03 and sta for another hostel, H1 being approved');
select tests.stop_acting();

-- DB-HOS-02: only someone verified and over 18, before their fields are looked at.

select tests.act_as('uma');
select is(pg_temp.try_apply(), 'NOT_VERIFIED', 'DB-HOS-02 uma, onboarded but unverified, is refused');
select is(
  pg_temp.try_apply(pg_temp.details('{"name": "a"}')), 'NOT_VERIFIED',
  'DB-HOS-02 verification is checked before the fields'
);
select tests.act_as('rex');
select is(pg_temp.try_apply(), 'NOT_VERIFIED', 'DB-HOS-02 rex, whose verification was revoked, is refused');
-- The cast has no verified profile that isn't over 18, so ref stands in for one.
select tests.stop_acting();
update public.profiles set verification_status = 'verified' where id = tests.id('ref');
select tests.act_as('ref');
select is(pg_temp.try_apply(), 'NOT_VERIFIED', 'DB-HOS-02 a verified profile not marked over 18 is refused');

-- DB-HOS-08: sam is suspended.

select tests.act_as('sam');
select is(pg_temp.try_apply(), 'SUSPENDED', 'DB-HOS-08 sam, suspended, is refused');
select tests.stop_acting();
update public.profiles set verification_status = 'revoked' where id = tests.id('sam');
select tests.act_as('sam');
select is(pg_temp.try_apply(), 'SUSPENDED', 'DB-HOS-08 suspension is checked before verification');

-- A caller with no profile, which the sign-up trigger prevents, or an account being deleted.
select tests.stop_acting();
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "99999999-9999-4999-8999-999999999999", "role": "authenticated"}', true);
select is(pg_temp.try_apply(), 'NOT_ALLOWED', 'DB-HOS-01 a caller with no profile is refused');
select tests.stop_acting();
update public.profiles set account_status = 'deleted' where id = tests.id('adm');
select tests.act_as('adm');
select is(pg_temp.try_apply(), 'NOT_ALLOWED', 'DB-HOS-01 an account being deleted is refused');
select tests.act_as('anon');
select throws_ok(
  $$ select public.apply_hostel('{}') $$, '42501', null, 'DB-HOS-01 anon can''t call apply_hostel'
);
select tests.stop_acting();
select is_empty(
  $$
    select 1 from public.hostels
    where applied_by in (tests.id('uma'), tests.id('rex'), tests.id('ref'), tests.id('sam'), tests.id('adm'))
  $$,
  'DB-HOS-02 none of the refusals wrote anything'
);

-- DB-HOS-09: a retry with the same details gives the pending application back.

select tests.act_as('hal');
select is(pg_temp.try_apply(), 'applied', 'DB-HOS-09 hal applies');
select results_eq(
  $$
    select id from public.apply_hostel(pg_temp.details(
      '{"name": "  Alfama Rest ", "address": " Rua do Teste 7", "city": "Lisbon  ", "applicant_role": " Manager",
        "website": " https://alfama-rest.curio.test ", "contact_email": " desk@alfama-rest.curio.test",
        "contact_phone": " +351 21 000 0000 "}'))
  $$,
  'select id from public.my_hostel_applications()',
  'DB-HOS-09 again with the same details, spaces round them, gives the same application'
);
select tests.stop_acting();
select is(pg_temp.applications('hal'), 1, 'DB-HOS-09 with one row');
select is(
  (select count(*)::integer
   from private.outbox_events as e join public.hostels as h on e.payload ->> 'hostel_id' = h.id::text
   where h.applied_by = tests.id('hal')),
  1, 'DB-HOS-09 and one event'
);

select tests.act_as('hal');
select is(
  pg_temp.try_apply(pg_temp.details(jsonb_build_object(c.field, c.changed))), 'NOT_ALLOWED',
  'DB-HOS-09 with a different ' || c.field || ' it''s refused'
)
from (values
  ('name', '"Alfama Rest 2"'::jsonb), ('address', '"Rua do Teste 8"'), ('city', '"Porto"'), ('country', '"ES"'),
  ('location', '{"lat": 38.7115, "lng": -9.13}'), ('timezone', '"Europe/London"'), ('website', 'null'),
  ('contact_email', '"hello@alfama-rest.curio.test"'), ('contact_phone', '"+351 21 000 0001"'),
  ('applicant_role', '"Owner"')
) as c (field, changed);
select tests.stop_acting();
delete from public.hostels where applied_by = tests.id('hal');

-- DB-HOS-12: each rule at its limit and just past it. Refusals name the first field that fails, in
-- the order apply_hostel checks them.

create temporary table refusals (n serial, description text, details jsonb, expected text);
insert into refusals (description, details, expected) values
  ('a name left out', pg_temp.details(without => 'name'), '{"name": "required"}'),
  ('a name of 1 character', pg_temp.details('{"name": "a"}'), '{"name": "too_short"}'),
  ('a name of 101 characters', pg_temp.details(jsonb_build_object('name', repeat('n', 101))), '{"name": "too_long"}'),
  ('a name that isn''t text', pg_temp.details('{"name": 12}'), '{"name": "invalid"}'),
  ('a name with a direction character', pg_temp.details(jsonb_build_object('name', 'Alfama' || U&'\202E' || ' Rest')), '{"name": "hidden_characters"}'),
  ('an address left out', pg_temp.details(without => 'address'), '{"address": "required"}'),
  ('an address of only spaces', pg_temp.details('{"address": "   "}'), '{"address": "required"}'),
  ('an address of 4 characters', pg_temp.details('{"address": "Rua "}'), '{"address": "too_short"}'),
  ('an address of 201 characters', pg_temp.details(jsonb_build_object('address', repeat('a', 201))), '{"address": "too_long"}'),
  ('an address that isn''t text', pg_temp.details('{"address": 7}'), '{"address": "invalid"}'),
  ('a city left out', pg_temp.details(without => 'city'), '{"city": "required"}'),
  ('a city of 101 characters', pg_temp.details(jsonb_build_object('city', repeat('c', 101))), '{"city": "too_long"}'),
  ('a city that isn''t text', pg_temp.details('{"city": ["Lisbon"]}'), '{"city": "invalid"}'),
  ('a country left out', pg_temp.details(without => 'country'), '{"country": "required"}'),
  ('an unknown country', pg_temp.details('{"country": "XX"}'), '{"country": "invalid"}'),
  ('a country in lower case', pg_temp.details('{"country": "pt"}'), '{"country": "invalid"}'),
  ('a country that isn''t text', pg_temp.details('{"country": ["PT"]}'), '{"country": "invalid"}'),
  ('a location left out', pg_temp.details(without => 'location'), '{"location": "required"}'),
  ('a location that isn''t an object', pg_temp.details('{"location": "38.7, -9.13"}'), '{"location": "invalid"}'),
  ('a latitude past 90', pg_temp.details('{"location": {"lat": 90.0000001, "lng": -9.13}}'), '{"location": "invalid"}'),
  ('a longitude past -180', pg_temp.details('{"location": {"lat": 38.7, "lng": -180.0000001}}'), '{"location": "invalid"}'),
  ('a latitude written as text', pg_temp.details('{"location": {"lat": "38.7", "lng": -9.13}}'), '{"location": "invalid"}'),
  ('a location with no longitude', pg_temp.details('{"location": {"lat": 38.7}}'), '{"location": "invalid"}'),
  ('a latitude too small for a double', pg_temp.details('{"location": {"lat": 1e-400, "lng": -9.13}}'), '{"location": "invalid"}'),
  ('a time zone left out', pg_temp.details(without => 'timezone'), '{"timezone": "required"}'),
  ('a time zone that isn''t text', pg_temp.details('{"timezone": ["Europe/Lisbon"]}'), '{"timezone": "invalid"}'),
  ('an unknown time zone', pg_temp.details('{"timezone": "Europe/Atlantis"}'), '{"timezone": "invalid"}'),
  ('a posix/ copy of a time zone', pg_temp.details('{"timezone": "posix/Europe/Lisbon"}'), '{"timezone": "invalid"}'),
  ('a right/ copy of a time zone', pg_temp.details('{"timezone": "right/Europe/Lisbon"}'), '{"timezone": "invalid"}'),
  ('posixrules, which isn''t a zone,', pg_temp.details('{"timezone": "posixrules"}'), '{"timezone": "invalid"}'),
  ('localtime, which isn''t a zone,', pg_temp.details('{"timezone": "localtime"}'), '{"timezone": "invalid"}'),
  ('Factory, which isn''t a zone,', pg_temp.details('{"timezone": "Factory"}'), '{"timezone": "invalid"}'),
  ('a website on http://', pg_temp.details('{"website": "http://alfama-rest.curio.test"}'), '{"website": "invalid"}'),
  ('a website of 201 characters', pg_temp.details(jsonb_build_object('website', rpad('https://hostel.example/', 201, 'x'))), '{"website": "too_long"}'),
  ('a website that isn''t text', pg_temp.details('{"website": ["https://alfama-rest.curio.test"]}'), '{"website": "invalid"}'),
  ('a contact email left out', pg_temp.details(without => 'contact_email'), '{"contact_email": "required"}'),
  ('a contact email with no @', pg_temp.details('{"contact_email": "desk.curio.test"}'), '{"contact_email": "invalid"}'),
  ('a contact email of 255 characters', pg_temp.details(jsonb_build_object('contact_email', lpad('@hostel.example', 255, 'x'))), '{"contact_email": "too_long"}'),
  ('a contact email in a list', pg_temp.details('{"contact_email": ["desk@curio.test"]}'), '{"contact_email": "invalid"}'),
  ('a contact phone in national format', pg_temp.details('{"contact_phone": "021 000 0000"}'), '{"contact_phone": "invalid"}'),
  ('a contact phone that isn''t text', pg_temp.details('{"contact_phone": 351210000000}'), '{"contact_phone": "invalid"}'),
  ('a role left out', pg_temp.details(without => 'applicant_role'), '{"applicant_role": "required"}'),
  ('a role that isn''t text', pg_temp.details('{"applicant_role": {}}'), '{"applicant_role": "invalid"}'),
  ('a role of 1 character', pg_temp.details('{"applicant_role": "x"}'), '{"applicant_role": "too_short"}'),
  ('a role of 61 characters', pg_temp.details(jsonb_build_object('applicant_role', repeat('r', 61))), '{"applicant_role": "too_long"}'),
  ('details left out altogether', null, '{"name": "required"}'),
  ('a city and a website wrong at once, naming only the city', pg_temp.details('{"city": "", "website": "x"}'), '{"city": "required"}');
grant select on refusals to authenticated;

select tests.act_as('hal');
select is(
  pg_temp.try_apply(r.details), 'INVALID_INPUT ' || r.expected, 'DB-HOS-12 ' || r.description || ' is refused'
)
from refusals as r
order by r.n;
select tests.stop_acting();
select is(pg_temp.applications('hal'), 0, 'DB-HOS-12 nothing is written');
select is(pg_temp.events(), 4, 'DB-HOS-12 nor any event: only those of the four applications above');

select tests.act_as('hal');
select is(
  pg_temp.try_apply(jsonb_build_object(
    'name', 'Al', 'address', 'Rua 1', 'city', 'A', 'country', 'AR', 'location', '{"lat": -90, "lng": -180}'::jsonb,
    'timezone', 'America/Argentina/Buenos_Aires', 'contact_email', 'a@b.c', 'applicant_role', 'It')),
  'applied',
  'DB-HOS-12 the shortest of each is accepted, with a three-part time zone and no website or phone'
);
select tests.stop_acting();
delete from public.hostels where applied_by = tests.id('hal');
select tests.act_as('hal');
select is(
  pg_temp.try_apply(jsonb_build_object(
    'name', repeat('n', 100), 'address', repeat('a', 200), 'city', repeat('c', 100), 'country', 'PT',
    'location', '{"lat": 90, "lng": 180}'::jsonb, 'timezone', 'Europe/Lisbon',
    'website', rpad('https://hostel.example:8443/en/rooms?lang=', 200, 'e'),
    'contact_email', lpad('@hostel.example', 254, 'x'),
    'contact_phone', '+123456789012345', 'applicant_role', repeat('r', 60))),
  'applied',
  'DB-HOS-12 and the longest'
);
select tests.stop_acting();

select * from finish();
rollback;
