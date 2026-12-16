-- Run once in the SQL Editor after you have created your own login
-- (Authentication > Users > Add user > Create new user, tick "Auto Confirm User").
-- Replace the email below with that login's email, then Run.
-- After this, add every other staff member from the admin portal (Users & roles > Invite staff).

with me as (
  select id from public.profiles where lower(email) = lower('you@example.com')
)
insert into public.user_roles (user_id, role)
select id, 'owner' from me
on conflict (user_id) do update set role = 'owner';

update public.profiles set kind = 'staff', is_active = true where lower(email) = lower('you@example.com');

-- Should show one row with role = owner. No row means the email did not match a login.
select p.email, r.role from public.profiles p join public.user_roles r on r.user_id = p.id where lower(p.email) = lower('you@example.com');
