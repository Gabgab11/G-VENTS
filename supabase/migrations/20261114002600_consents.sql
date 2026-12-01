-- Terms & Conditions consent (Change 8): a required checkbox when a guest registers for an event
-- (free or paid) and when a host creates an event. Each acceptance is recorded here, in the same
-- transaction as the order/event it belongs to, with the Terms version the person agreed to -- so we
-- can later show exactly which Terms they accepted. The paid "non-refundable" acknowledgment keeps its
-- own column on orders (non_refundable_accepted_at) and is unchanged.
--
-- gventz-api only (written by ConsentLog): RLS with a gventz_api policy, the same posture as
-- registration_links / orders. Append-only in practice; never returned to the public.
--
-- subject_type / subject_id point at the order ('order') or event ('event'). The reference is
-- polymorphic, so there is no single foreign key, and the record is deliberately kept even if the
-- order/event is later removed. Additive and backward compatible: a new table only.

set local lock_timeout = '5s';

create table if not exists public.consents (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid,
  kind          text not null check (char_length(kind) between 1 and 40),
  version       text not null check (char_length(version) between 1 and 80),
  subject_type  text not null check (subject_type in ('order', 'event')),
  subject_id    uuid not null,
  accepted_at   timestamptz not null,
  created_at    timestamptz not null default now()
);

create index if not exists consents_subject_idx on public.consents (subject_type, subject_id);
create index if not exists consents_user_idx    on public.consents (user_id) where user_id is not null;

comment on table public.consents is
  'Change 8: a person''s acceptance of the Terms when registering (orders) or creating an event (events). gventz-api only; append-only.';
comment on column public.consents.user_id is
  'Who agreed: the buyer (orders) or the host (events); null only when there is no account row.';
comment on column public.consents.version is
  'The Terms version the person agreed to (ConsentLog.CURRENT_TERMS_VERSION), so we can show exactly what they accepted.';
comment on column public.consents.subject_type is
  'What the consent is for: order | event. subject_id points at that row (polymorphic; no foreign key).';

-- Row-level security and grants: the API role only (same posture as registration_links / orders).
alter table public.consents enable row level security;
revoke all on table public.consents from anon, authenticated;
grant select, insert, update, delete on table public.consents to gventz_api;
drop policy if exists "api_all" on public.consents;
create policy "api_all" on public.consents for all to gventz_api using (true) with check (true);

-- Rollback (forward-only migrations; documented for reference):
--   drop table public.consents;
