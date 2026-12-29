-- Who reads hostels, their staff and the applications behind them (T36). Uses the seed cast: H1 is
-- approved, with sta as its owner, and H2 is bea's application, pending.
begin;
create extension if not exists pgtap with schema extensions;
select plan(22);

select tests.set_clock();

-- The seed's hostels the current fixture reads directly, such as 'H1 H2'; null for none.
create function pg_temp.readable() returns text
  language sql
as $$
  select string_agg(f.name, ' ' order by f.name)
  from unnest(array['H1', 'H2']) as f (name)
  join public.hostels as h on h.id = tests.id(f.name);
$$;

grant execute on all functions in schema pg_temp to authenticated;

-- DB-RLS-24: approved hostels are for everyone signed in, and an application for its applicant.

select tests.act_as('uma');
select is(pg_temp.readable(), 'H1', 'DB-RLS-24 uma reads H1, which is approved, and not H2, which is pending');
select tests.act_as('bea');
select is(pg_temp.readable(), 'H1 H2', 'DB-RLS-24 bea reads her own pending application');
select tests.stop_acting();
update public.hostels set status = 'rejected' where id = tests.id('H2');
select tests.act_as('uma');
select is(pg_temp.readable(), 'H1', 'DB-RLS-24 uma doesn''t read H2 once it''s rejected');
select tests.act_as('bea');
select is(pg_temp.readable(), 'H1 H2', 'DB-RLS-24 bea still does');
select tests.act_as('uma');
select results_eq(
  $$ select name, address, city, country, timezone, website, status from public.hostels $$,
  $$
    values ('Gra' || chr(231) || 'a Hostel', 'Rua da Amostra 10', 'Lisbon', 'PT', 'Europe/Lisbon',
            'https://graca-hostel.curio.test', 'approved')
  $$,
  'DB-RLS-24 uma reads what H1 shows to everyone'
);
select throws_ok(
  format('select %I from public.hostels', c.name), '42501', null, 'DB-RLS-24 but not its ' || c.name
)
from unnest(array['contact_email', 'contact_phone', 'applicant_role', 'applied_by', 'reviewed_at', 'created_at']) as c (name);

select tests.act_as('anon');
select throws_ok('select id from public.hostels', '42501', null, 'DB-RLS-24 someone signed out reads no hostel');

-- Every write goes through a function.
select tests.act_as('vic');
select throws_ok(
  $$
    insert into public.hostels (name, address, city, country, location, timezone, contact_email, applicant_role,
                                status, applied_by)
    values ('Vic''s', 'Rua do Teste 7', 'Lisbon', 'PT', 'SRID=4326;POINT(-9.13 38.71)', 'Europe/Lisbon',
            'vic@curio.test', 'Owner', 'approved', tests.id('vic'))
  $$,
  '42501', null, 'DB-RLS-24 vic can''t add an approved hostel himself'
);
select tests.act_as('bea');
select throws_ok(
  $$ update public.hostels set status = 'approved' $$, '42501', null, 'DB-RLS-24 bea can''t approve her own application'
);

-- DB-RLS-25: a hostel's staff are for its staff and admins, and only a decision adds one.

select tests.act_as('vic');
select throws_ok(
  $$ insert into public.hostel_staff (hostel_id, user_id, staff_role) values (tests.id('H1'), tests.id('vic'), 'staff') $$,
  '42501', null, 'DB-RLS-25 vic can''t add himself as H1''s staff'
);
select is_empty('select 1 from public.hostel_staff', 'DB-RLS-25 nor read who they are');
select tests.act_as('sta');
select results_eq(
  'select user_id, staff_role from public.hostel_staff', $$ values (tests.id('sta'), 'owner') $$,
  'DB-RLS-25 sta reads H1''s, which is her own row'
);
select tests.act_as('adm');
select results_eq(
  'select user_id from public.hostel_staff', $$ values (tests.id('sta')) $$, 'DB-RLS-25 and adm reads it as an admin'
);

-- DB-HOS-10: the caller's own applications, with the details the hostels table keeps from readers.

select tests.stop_acting();
insert into public.hostels (id, name, address, city, country, location, timezone, website, contact_email,
                            contact_phone, applicant_role, status, applied_by, reviewed_at, created_at)
values
  ('c0000000-0000-4000-8000-0000000000a1', 'Alfama Rest', 'Rua do Teste 7', 'Lisbon', 'PT',
   'SRID=4326;POINT(-9.13 38.7114)', 'Europe/Lisbon', 'https://alfama-rest.curio.test',
   'desk@alfama-rest.curio.test', '+351 21 000 0000', 'Manager', 'rejected', tests.id('vic'),
   '2027-01-06 12:00:00+00', '2027-01-05 12:00:00+00'),
  ('c0000000-0000-4000-8000-0000000000a2', 'Alfama Rest', 'Rua do Teste 9', 'Lisbon', 'PT',
   'SRID=4326;POINT(-9.1301 38.7115)', 'Europe/Lisbon', null, 'desk@alfama-rest.curio.test', null, 'Owner',
   'pending', tests.id('vic'), null, '2027-01-09 12:00:00+00');

select tests.act_as('vic');
select results_eq(
  $$
    select id, name, address, city, country, location, timezone, website, contact_email, contact_phone,
      applicant_role, status, applied_by, reviewed_at, created_at
    from public.my_hostel_applications()
  $$,
  $$
    values
      ('c0000000-0000-4000-8000-0000000000a2'::uuid, 'Alfama Rest', 'Rua do Teste 9', 'Lisbon', 'PT',
       '{"lat": 38.7115, "lng": -9.1301}'::jsonb, 'Europe/Lisbon', null, 'desk@alfama-rest.curio.test', null,
       'Owner', 'pending', tests.id('vic'), null::timestamptz, '2027-01-09 12:00:00+00'::timestamptz),
      ('c0000000-0000-4000-8000-0000000000a1'::uuid, 'Alfama Rest', 'Rua do Teste 7', 'Lisbon', 'PT',
       '{"lat": 38.7114, "lng": -9.13}'::jsonb, 'Europe/Lisbon', 'https://alfama-rest.curio.test',
       'desk@alfama-rest.curio.test', '+351 21 000 0000', 'Manager', 'rejected', tests.id('vic'),
       '2027-01-06 12:00:00+00'::timestamptz, '2027-01-05 12:00:00+00'::timestamptz)
  $$,
  'DB-HOS-10 vic gets both applications, the pending one first since it''s newer, with every detail'
);
select tests.act_as('pia');
select is_empty('select 1 from public.my_hostel_applications()', 'DB-HOS-10 pia, who has never applied, gets none');
select tests.stop_acting();
select set_eq(
  $$
    select a.attname::text from pg_attribute as a
    where a.attrelid = 'public.hostels'::regclass and a.attnum > 0 and not a.attisdropped
  $$,
  $$
    select unnest(p.proargnames) from pg_proc as p where p.oid = 'public.my_hostel_applications()'::regprocedure
  $$,
  'DB-HOS-10 every column of hostels is there'
);
select tests.act_as('anon');
select throws_ok(
  'select public.my_hostel_applications()', '42501', null, 'DB-HOS-10 someone signed out can''t call it'
);

select * from finish();
rollback;
