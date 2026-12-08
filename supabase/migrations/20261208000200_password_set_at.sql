-- profiles.password_set_at (Change 9): when the account set its own password.
--
-- Sign-in is moving to a password plus the email code. Accounts made before that have none, so they
-- still sign in with a code and gventz-api then refuses every action with auth.password_setup_required
-- until they set one; the website routes them to the set-password page.
--
-- Why a column of our own rather than reading Supabase: auth.users.encrypted_password is NOT a
-- signal. Supabase writes a bcrypt hash there when an account is created by email code, so it is
-- never null and looks identical to a real password (verified against a local Supabase: before
-- `$2a$10$XmY...`, after setting one `$2a$10$PXY...`, with the same providers `["email"]`). Nothing
-- in the auth schema distinguishes the two, so the fact has to be recorded where we control it.
--
-- gventz-api sets the password itself through the Supabase Admin API (POST /v1/me/password) and
-- stamps this column in the same request, so the column cannot say "done" unless the API really did
-- it. Null = no password yet.

set local lock_timeout = '5s';

-- A first attempt at this (version 20261208000100, since withdrawn) added public.has_password(uuid),
-- which read auth.users.encrypted_password. That is no signal: Supabase fills it with a bcrypt hash
-- for accounts created by email code too, so it answered true for everyone. A database that applied
-- that version has the function and has 20261208000100 recorded, which is why this is a NEW version
-- rather than a rewrite of that one -- a rewrite would be skipped there and the column never added.
drop function if exists public.has_password(uuid);

alter table public.profiles
  add column if not exists password_set_at timestamptz;

comment on column public.profiles.password_set_at is
  'Change 9: when the account set its own password (gventz-api did the write). Null = none yet, so the password-setup gate applies.';

-- Rollback (forward-only migrations; documented for reference):
--   alter table public.profiles drop column password_set_at;
