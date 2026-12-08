-- public.has_password(user): whether a Supabase account has a password set, for gventz-api's
-- password-setup gate (Change 9).
--
-- Sign-in is moving to password + email code. Existing accounts were created passwordless (email
-- codes only), so they can still sign in with a code, but gventz-api then refuses every action with
-- auth.password_setup_required until a password exists, and the website routes them to the
-- set-password page. The password itself is set through Supabase Auth from the browser
-- (supabase.auth.updateUser), so it never passes through gventz-api; this function is how the API
-- learns the real state instead of trusting the client to say it is done.
--
-- gventz_api has no access to the auth schema, so it asks through this function, which reads one row
-- and returns only true or false -- the same shape and posture as public.email_confirmed.
--
-- Only gventz_api may call it: EXECUTE is revoked from PUBLIC (new functions are executable by
-- PUBLIC by default), anon and authenticated (supabase/tests/data_api_closed.test.sql).

set local lock_timeout = '5s';

create or replace function public.has_password(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from auth.users u
     where u.id = p_user
       and u.encrypted_password is not null
       and u.encrypted_password <> ''
       and u.deleted_at is null
  );
$$;

comment on function public.has_password(uuid) is
  'gventz-api only: true when the account has a password set. Drives the password-setup gate (Change 9).';

revoke execute on function public.has_password(uuid) from public, anon, authenticated;
grant execute on function public.has_password(uuid) to gventz_api;

-- Rollback (forward-only migrations; documented for reference):
--   drop function public.has_password(uuid);
