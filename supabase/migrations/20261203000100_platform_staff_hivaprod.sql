-- Two hivaprod addresses join G-ventZ platform staff (owner's request, 2026-12-03). After they sign
-- in at /admin/sign-in and set up two-step sign-in, they can invite further staff from
-- /admin/settings. Lowercase, as the table requires. Existing staff are unchanged, and an address
-- already on the list (added by invitation, say) keeps its row.
set lock_timeout = '5s';

insert into public.platform_staff (email, note)
values
  ('abayomi.john-afolabi@hivaprod.com', 'hivaprod'),
  ('oluwatobiloba.onawale@hivaprod.com', 'hivaprod')
on conflict (email) do nothing;
