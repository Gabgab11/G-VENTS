-- Account deletion (Change 7, D112-D116): a user can delete their own account from the website's
-- My account page (DELETE /v1/me in gventz-api). Deletion is a "soft delete" of the person's
-- records and a hard delete of their sign-in:
--   * the profile row is kept so historical registrations, tickets and orders keep a valid foreign
--     key, but every personal field is scrubbed to an anonymous placeholder (gventz-api does this);
--   * deleted_at marks when it happened, and is the flag the deletion path reads to stay idempotent;
--   * the host's events are cancelled (guests are notified) by the same request;
--   * the Supabase auth.users row is hard-deleted by gventz-api with the project secret key, so the
--     person can't sign in again and the email address is freed for a fresh sign-up.
-- There is no recovery window (D113): once deleted, the account is gone.
--
-- This migration only adds the column and its index; the anonymisation UPDATE lives in gventz-api
-- (DrizzleProfileRepository.anonymize). Adding a nullable column is a metadata-only change in
-- Postgres 11+, so the lock is brief. Expand only; gventz_api already has update on profiles.

set local lock_timeout = '5s';

alter table public.profiles
  add column if not exists deleted_at timestamptz;

comment on column public.profiles.deleted_at is
  'Change 7: when the account was deleted; the row is kept but its personal fields are anonymised. Null = active.';

-- Small partial index for the rare "list deleted accounts" admin/maintenance reads; the hot path
-- (active profiles) never pays for it.
create index if not exists profiles_deleted_at_idx
  on public.profiles (deleted_at)
  where deleted_at is not null;
