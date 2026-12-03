-- The hivaprod staff from 20261203000100_platform_staff_hivaprod.sql.
begin;

select plan(3);
select is((select count(*)::int from public.platform_staff
            where email in ('abayomi.john-afolabi@hivaprod.com', 'oluwatobiloba.onawale@hivaprod.com')), 2,
  'both hivaprod addresses are staff');
select is((select count(*)::int from public.platform_staff where email like '%@hivaprod.com' and email <> lower(email)), 0,
  'stored in lowercase, so the API''s lowercase match finds them');
select is((select count(*)::int from public.platform_staff where email = 'stefaneey@gmail.com'), 1,
  'existing staff are unchanged');

select * from finish();
rollback;
