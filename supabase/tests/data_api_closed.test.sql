-- The Data API is closed on the public schema (20261113000100), and the old app's functions and
-- policies are gone (20261114000200): visitors (anon) and signed-in users (authenticated) can't
-- read, write or call anything there directly. All data goes through gventz-api, which connects
-- as gventz_api. Run by `supabase test db`; rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

-- Every table and sequence, now and in future migrations.
select is(
  (select array_agg(c.relname order by c.relname) from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm', 'f')
      and (has_table_privilege('anon', c.oid, 'select, insert, update, delete, truncate, references, trigger')
        or has_table_privilege('authenticated', c.oid, 'select, insert, update, delete, truncate, references, trigger'))),
  null, 'no table or view in public is open to anon or authenticated');
select is(
  (select array_agg(c.relname order by c.relname) from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'S'
      and (has_sequence_privilege('anon', c.oid, 'usage, select, update')
        or has_sequence_privilege('authenticated', c.oid, 'usage, select, update'))),
  null, 'no sequence in public is open to anon or authenticated');

-- Every callable function. A new function needs `revoke execute ... from public` (PUBLIC can
-- execute new functions by default).
select is(
  (select array_agg(p.proname::text order by p.proname) from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.prokind in ('f', 'p')
      and p.prorettype <> 'trigger'::regtype
      and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))),
  null, 'no function in public can be called by anon or authenticated');

-- The old app's functions and policies are dropped (20261114000200, 20261114000600). Only the
-- helper the events trigger uses remains, with the API's email check and the search folding
-- (20261114001900); every remaining table policy is for gventz_api, and
-- the event-covers bucket has no policies: the API uses it with the secret key and flyers are read
-- through public URLs.
select is(
  (select array_agg(p.proname::text order by p.proname) from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.prokind in ('f', 'p')
      and p.prorettype <> 'trigger'::regtype),
  array['email_confirmed', 'has_event_role', 'has_password', 'search_fold'],
  'only the trigger helper, the API''s email and password checks and the search folding remain');
select ok(has_function_privilege('gventz_api', 'public.email_confirmed(uuid, text)', 'execute'),
  'the API role can ask whether an account''s email is confirmed');
select ok(has_function_privilege('gventz_api', 'public.has_password(uuid)', 'execute'),
  'the API role can ask whether an account has a password (Change 9)');
select is(
  (select array_agg(tablename || '.' || policyname order by tablename, policyname) from pg_policies
    where schemaname = 'public' and roles <> array['gventz_api']::name[]),
  null, 'every table policy in public is for gventz_api only');
select is(
  (select array_agg(policyname::text order by policyname) from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and coalesce(qual, '') || coalesce(with_check, '') like '%event-covers%'),
  null, 'no storage policy opens the event-covers bucket to visitors or signed-in users');
select is((select public from storage.buckets where id = 'event-covers'), true,
  'event-covers stays a public bucket, so flyer URLs keep working');

insert into auth.users (id, email, aud, role) values
  ('11111111-1111-1111-1111-111111111111', 'host@example.com', 'authenticated', 'authenticated');
insert into public.events (id, owner_id, title, slug, category, starts_at, status, visibility) values
  ('33333333-3333-3333-3333-333333333333', '11111111-1111-1111-1111-111111111111', 'Public', 'public-ev',
   'Music', now() + interval '7 days', 'published', 'public');
insert into public.ticket_tiers (id, event_id, name) values
  ('44444444-4444-4444-4444-444444444444', '33333333-3333-3333-3333-333333333333', 'Free');

-- What the old app did, refused now.
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok($$select count(*) from public.events$$, '42501', null, 'visitors cannot list events directly');

reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
select throws_ok(
  $$update public.events set title = 'Changed' where id = '33333333-3333-3333-3333-333333333333'$$,
  '42501', null, 'the owner cannot edit their event outside the API');

-- The API is unaffected.
reset role;
select ok(not public.email_confirmed('11111111-1111-1111-1111-111111111111', 'host@example.com'),
  'an account that has not confirmed its email does not match');
update auth.users set email_confirmed_at = now() where id = '11111111-1111-1111-1111-111111111111';
set local role gventz_api;
select ok(public.email_confirmed('11111111-1111-1111-1111-111111111111', ' Host@Example.com'),
  'a confirmed account matches its email in any case');
select ok(not public.email_confirmed('11111111-1111-1111-1111-111111111111', 'other@example.com'),
  'another email never matches the account');
-- Change 9: the password-setup gate asks through has_password (20261208000100).
select ok(not public.has_password('11111111-1111-1111-1111-111111111111'),
  'an account made before passwords existed has none');
reset role;
update auth.users set encrypted_password = '$2a$10$notarealhashonlyfortheassertion' where id = '11111111-1111-1111-1111-111111111111';
set local role gventz_api;
select ok(public.has_password('11111111-1111-1111-1111-111111111111'),
  'an account that has set a password is reported as having one');
reset role;
set local role gventz_api;
select is((select count(*)::int from public.events where id = '33333333-3333-3333-3333-333333333333'), 1,
  'the API role still reads events');
select lives_ok(
  $$update public.events set title = 'Renamed by the API' where id = '33333333-3333-3333-3333-333333333333'$$,
  'the API role still writes events (triggers still fire)');

select * from finish();
rollback;
