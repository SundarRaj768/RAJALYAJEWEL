-- Accounts created before customer accounts existed (20261217000100_customers) have no
-- customer_profiles row, so saving "Profile" changed nothing and failed. This adds the missing rows
-- once, and gives the signed-in user a way to create their own row if it is ever missing again.
-- Nothing else changes: customers still cannot insert or delete profile rows directly, and a
-- profile row never grants any staff permission.

insert into public.customer_profiles (user_id, full_name, phone)
select u.id,
       left(regexp_replace(coalesce(nullif(p.full_name, ''), u.raw_user_meta_data ->> 'full_name', ''), '[<>]', '', 'g'), 120),
       case when coalesce(u.raw_user_meta_data ->> 'phone', '') ~ '^\+?[0-9][0-9 ]{8,16}$' then u.raw_user_meta_data ->> 'phone' else '' end
from auth.users u
left join public.profiles p on p.id = u.id
on conflict (user_id) do nothing;

-- the signed-in user's own profile row, with default (empty, no-marketing) values if it is missing
create or replace function public.ensure_my_customer_profile() returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  insert into public.customer_profiles (user_id) values (uid) on conflict (user_id) do nothing;
end $$;
revoke execute on function public.ensure_my_customer_profile() from public, anon;
grant execute on function public.ensure_my_customer_profile() to authenticated;
