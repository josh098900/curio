-- What joining lets someone read: an activity's exact meeting point, and who else is going. Uses the
-- seed cast, with the clock pinned to the seed's time, Sunday 10 January 2027, 12:00 UTC. A1 is
-- hal's; sta, rex (verification revoked after joining) and sam (suspended after joining) are going.
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

select tests.set_clock();

-- A1's meeting note as the current fixture reads it, for the row that holds its exact point; null
-- when they can't read it.
create function pg_temp.meeting_note() returns text
  language sql
  as $$ select meeting_note from public.activity_locations where activity_id = tests.id('A1') $$;

-- Whose A1 participant rows the current fixture reads, such as 'rex sam sta'; null for none.
create function pg_temp.participants() returns text
  language sql
as $$
  select string_agg(f.name, ' ' order by f.name)
  from unnest(array['uma', 'pia', 'vic', 'hal', 'bea', 'sam', 'rex', 'ref', 'sta', 'adm']) as f (name)
  join public.activity_participants as p on p.user_id = tests.id(f.name) and p.activity_id = tests.id('A1');
$$;

grant execute on all functions in schema pg_temp to authenticated;

-- DB-RLS-11 to DB-RLS-13: the exact meeting point is for the host and the people going.

select tests.act_as('vic');
select is(pg_temp.meeting_note(), null, 'DB-RLS-11 vic, who hasn''t joined A1, doesn''t read its exact meeting point');

select tests.act_as('hal');
select is(pg_temp.meeting_note(), 'By the tiled bench at the viewpoint', 'DB-RLS-12 hal, its host, reads it');
select tests.act_as('sta');
select is(pg_temp.meeting_note(), 'By the tiled bench at the viewpoint', 'DB-RLS-12 sta, who has joined, reads it');
select is(
  (select count(*)::integer from public.activity_locations), 4,
  'DB-RLS-12 and otherwise only those of A2 and A4, which she has joined too, and A6, which she hosts'
);

select tests.act_as('sam');
select is(pg_temp.meeting_note(), null, 'DB-RLS-13 sam, suspended after joining, doesn''t');
select tests.act_as('rex');
select is(pg_temp.meeting_note(), null, 'DB-RLS-13 rex, whose verification was revoked after joining, doesn''t');
select tests.stop_acting();
update public.profiles set verification_status = 'verified' where id = tests.id('rex');
select tests.act_as('rex');
select is(
  pg_temp.meeting_note(), 'By the tiled bench at the viewpoint',
  'DB-RLS-13 rex reads it again once he has verified again'
);

-- DB-RLS-14 and DB-RLS-41: the participant list is for the host and the people going too.

select tests.act_as('vic');
select is(pg_temp.participants(), null, 'DB-RLS-14 vic, who hasn''t joined A1, reads none of its participant rows');

select tests.act_as('hal');
select is(pg_temp.participants(), 'rex sam sta', 'DB-RLS-41 hal, the host, reads everyone going to A1');
select tests.act_as('sta');
select is(pg_temp.participants(), 'rex sam sta', 'DB-RLS-41 so does sta, who has joined');
select tests.act_as('sam');
select is(pg_temp.participants(), 'sam', 'DB-RLS-41 sam, suspended after joining, reads only his own row');
select tests.stop_acting();
update public.profiles set verification_status = 'revoked' where id = tests.id('rex');
select tests.act_as('rex');
select is(pg_temp.participants(), 'rex', 'DB-RLS-41 rex, whose verification was revoked, reads only his own');

-- A block hides each person's row from the other, whichever of them made it.
select tests.stop_acting();
insert into public.blocks (blocker_id, blocked_id) values
  (tests.id('sta'), tests.id('rex')), (tests.id('sam'), tests.id('hal'));
select tests.act_as('sta');
select is(pg_temp.participants(), 'sam sta', 'DB-RLS-41 sta doesn''t read the row of rex, whom she blocked');
select tests.act_as('hal');
select is(pg_temp.participants(), 'rex sta', 'DB-RLS-41 hal doesn''t read the row of sam, who blocked him');
select tests.stop_acting();
delete from public.blocks where blocker_id in (tests.id('sta'), tests.id('sam'));

-- Leaving, or being removed.
update public.activity_participants set status = 'left'
where activity_id = tests.id('A1') and user_id = tests.id('sta');
update public.activity_participants set status = 'removed'
where activity_id = tests.id('A1') and user_id = tests.id('rex');
update public.profiles set verification_status = 'verified' where id = tests.id('rex');
select tests.act_as('sta');
select is(pg_temp.meeting_note(), null, 'DB-RLS-13 sta no longer reads the exact meeting point once she has left');
select is(pg_temp.participants(), 'sta', 'DB-RLS-41 and reads only her own row');
select tests.act_as('rex');
select is(pg_temp.meeting_note(), null, 'DB-RLS-13 nor does rex once he has been removed, though verified');
select is(pg_temp.participants(), 'rex', 'DB-RLS-41 and he reads only his own row');
select tests.act_as('hal');
select is(pg_temp.participants(), 'sam', 'DB-RLS-41 hal reads no one who left or was removed');

-- A suspended host.
select tests.stop_acting();
update public.profiles set account_status = 'suspended' where id = tests.id('hal');
select tests.act_as('hal');
select is(pg_temp.meeting_note(), null, 'DB-RLS-13 hal, suspended, no longer reads the exact meeting point');
select is(pg_temp.participants(), null, 'DB-RLS-41 nor any participant row');

-- DB-RLS-15: no client writes participant rows except through the functions.

select tests.act_as('vic');
select throws_ok(
  $$ insert into public.activity_participants (activity_id, user_id, status) values (tests.id('A1'), auth.uid(), 'joined') $$,
  '42501', null,
  'DB-RLS-15 vic can''t add himself to A1 directly'
);
select tests.act_as('sta');
select throws_ok(
  $$ update public.activity_participants set status = 'joined' where user_id = auth.uid() $$, '42501', null,
  'DB-RLS-15 sta can''t put herself back directly'
);
select tests.stop_acting();
select ok(
  not has_any_column_privilege('authenticated', 'public.activity_participants', 'INSERT, UPDATE')
    and not has_table_privilege('authenticated', 'public.activity_participants', 'DELETE'),
  'DB-RLS-15 nobody signed in holds insert, update or delete on participant rows'
);

select * from finish();
rollback;
