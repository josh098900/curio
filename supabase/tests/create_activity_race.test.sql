-- DB-CRE-10 at the same moment: two calls from one host with the same id. The second can't see the
-- first's activity until it commits, so it gets past the retry check and waits behind the first.
-- Once the first commits, it gets the first's activity back rather than an error, and uses no
-- token. The two connections of tests.connect_racers() commit for real, so the end deletes what
-- they made. They act as bea, whose create bucket no other test uses.
begin;
create extension if not exists pgtap with schema extensions;
create extension if not exists dblink with schema extensions;
select plan(4);

select tests.connect_racers();

-- The same call from either connection: bea's activity with a fixed id, returning its id and title.
create function pg_temp.call(title text) returns text
  language sql
  as $$
    select format(
      $sql$
        select a.id::text || ' ' || a.title
        from public.create_activity('e0000000-0000-4000-8000-0000000000aa',
          jsonb_build_object('title', %L, 'category', 'food', 'timezone', 'Europe/Lisbon',
            'starts_at', '2027-01-15T18:00:00Z', 'ends_at', '2027-01-15T20:00:00Z',
            'area_label', 'Baixa', 'max_participants', 4),
          '{"lat": 38.7105, "lng": -9.1366}', null, null) as a
      $sql$, title)
  $$;

select extensions.dblink_exec('first', 'begin');
select extensions.dblink_exec('first', 'do $do$ begin perform tests.set_clock(); perform tests.act_as(''bea''); end $do$');
select is(
  (select result from extensions.dblink('first', pg_temp.call('First call')) as r (result text)),
  'e0000000-0000-4000-8000-0000000000aa First call',
  'DB-CRE-10 the first call creates bea''s activity, and holds it until it commits'
);

select extensions.dblink_exec('second', 'begin');
select extensions.dblink_exec('second', 'do $do$ begin perform tests.set_clock(); perform tests.act_as(''bea''); end $do$');
select extensions.dblink_send_query('second', pg_temp.call('Second call'));
select ok(tests.second_waits_for_first(), 'DB-CRE-10 a second call with the same id at the same moment waits for it');

-- The second call's answer, or its error, so a failure still reaches the clean-up below.
create function pg_temp.second_answer() returns text
  language plpgsql
as $$
declare
  answer text;
begin
  select r.result into answer from extensions.dblink_get_result('second') as r (result text);
  return answer;
exception when others then
  return sqlerrm;
end;
$$;

select extensions.dblink_exec('first', 'commit');
select is(
  pg_temp.second_answer(),
  'e0000000-0000-4000-8000-0000000000aa First call',
  'DB-CRE-10 then gets the first call''s activity back, not an error'
);
select * from extensions.dblink_get_result('second', false) as r (result text);
select extensions.dblink_exec('second', 'commit');

select is(
  (select tokens from private.rate_limit_buckets where user_id = tests.id('bea') and action = 'create'),
  4,
  'DB-CRE-10 and one token used, by the first call'
);

-- What the two connections committed.
select extensions.dblink_exec('first', format(
  $sql$
    delete from public.activities where id = 'e0000000-0000-4000-8000-0000000000aa';
    delete from private.rate_limit_buckets where user_id = %L and action = 'create';
  $sql$, tests.id('bea')));
select extensions.dblink_disconnect('first');
select extensions.dblink_disconnect('second');

select * from finish();
rollback;
