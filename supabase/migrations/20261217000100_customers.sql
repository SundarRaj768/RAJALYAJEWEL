-- Phase 4.1: customer accounts (kept apart from staff), addresses, wishlist, saved looks,
-- communication preferences and privacy requests.

-- New sign-ups are customers. Staff are made only by the owner (invite-staff / make-owner.sql),
-- and admin access still needs a row in user_roles, which customers can never write.
alter table public.profiles alter column kind set default 'customer';

-- Giving someone a staff role (owner only, see user_roles policies) marks their profile as staff.
create or replace function public.role_marks_staff() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    update public.profiles set kind = 'customer' where id = old.user_id;
    return old;
  end if;
  update public.profiles set kind = 'staff' where id = new.user_id and kind <> 'staff';
  return new;
end $$;
create trigger user_roles_marks_staff after insert or update or delete on public.user_roles for each row execute function public.role_marks_staff();
revoke execute on function public.role_marks_staff() from public, anon, authenticated;

create table public.customer_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '' check (length(full_name) <= 120 and full_name !~ '[<>]'),
  phone text not null default '' check (phone = '' or phone ~ '^\+?[0-9][0-9 ]{8,16}$'),
  order_updates_email boolean not null default true,
  -- marketing is opt-in only
  marketing_email boolean not null default false,
  marketing_whatsapp boolean not null default false,
  deletion_requested_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger customer_profiles_touch before update on public.customer_profiles for each row execute function public.touch_row();

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name, kind)
  values (new.id, coalesce(new.email, ''), left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 120), 'customer')
  on conflict (id) do nothing;
  insert into public.customer_profiles (user_id, full_name, phone)
  values (new.id, left(regexp_replace(coalesce(new.raw_user_meta_data ->> 'full_name', ''), '[<>]', '', 'g'), 120),
          case when coalesce(new.raw_user_meta_data ->> 'phone', '') ~ '^\+?[0-9][0-9 ]{8,16}$' then new.raw_user_meta_data ->> 'phone' else '' end)
  on conflict (user_id) do nothing;
  return new;
end $$;

create table public.customer_addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  label text not null default 'Home' check (length(label) between 1 and 30),
  full_name text not null check (length(btrim(full_name)) between 1 and 120),
  phone text not null check (phone ~ '^\+?[0-9][0-9 ]{8,16}$'),
  line1 text not null check (length(btrim(line1)) between 3 and 200),
  line2 text not null default '' check (length(line2) <= 200),
  landmark text not null default '' check (length(landmark) <= 120),
  city text not null check (length(btrim(city)) between 2 and 80),
  district text not null default '' check (length(district) <= 80),
  state text not null check (length(btrim(state)) between 2 and 60),
  pincode text not null check (pincode ~ '^[1-9][0-9]{5}$'),
  country text not null default 'IN' check (country = 'IN'),
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (concat(full_name, line1, line2, landmark, city, district, state) !~ '[<>]')
);
create index customer_addresses_user_idx on public.customer_addresses (user_id);
create unique index customer_addresses_one_default on public.customer_addresses (user_id) where is_default;
create trigger customer_addresses_touch before update on public.customer_addresses for each row execute function public.touch_row();

create table public.wishlists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
create table public.wishlist_items (
  wishlist_id uuid not null references public.wishlists (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (wishlist_id, product_id)
);

create table public.saved_looks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null default 'My look' check (length(btrim(name)) between 1 and 60 and name !~ '[<>]'),
  client_id text check (client_id is null or length(client_id) <= 60),
  created_at timestamptz not null default now(),
  unique (user_id, client_id)
);
create table public.saved_look_items (
  look_id uuid not null references public.saved_looks (id) on delete cascade,
  slot text not null check (slot ~ '^[a-zA-Z]{1,20}$'),
  product_id uuid not null references public.products (id) on delete cascade,
  primary key (look_id, slot)
);
create index saved_looks_user_idx on public.saved_looks (user_id);

-- ---------------------------------------------------------------- row level security
alter table public.customer_profiles enable row level security;
alter table public.customer_addresses enable row level security;
alter table public.wishlists enable row level security;
alter table public.wishlist_items enable row level security;
alter table public.saved_looks enable row level security;
alter table public.saved_look_items enable row level security;
revoke all on public.customer_profiles, public.customer_addresses, public.wishlists, public.wishlist_items, public.saved_looks, public.saved_look_items from anon;

-- customers see and change only their own rows; the owner can read them for support
create policy own_read on public.customer_profiles for select to authenticated using (user_id = auth.uid() or public.has_role('owner'));
create policy own_update on public.customer_profiles for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke insert, delete on public.customer_profiles from authenticated;

create policy own_all on public.customer_addresses for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy owner_read on public.customer_addresses for select to authenticated using (public.has_role('owner'));

create policy own_all on public.wishlists for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy own_all on public.wishlist_items for all to authenticated
  using (exists (select 1 from public.wishlists w where w.id = wishlist_id and w.user_id = auth.uid()))
  with check (exists (select 1 from public.wishlists w where w.id = wishlist_id and w.user_id = auth.uid()));

create policy own_all on public.saved_looks for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy own_all on public.saved_look_items for all to authenticated
  using (exists (select 1 from public.saved_looks l where l.id = look_id and l.user_id = auth.uid()))
  with check (exists (select 1 from public.saved_looks l where l.id = look_id and l.user_id = auth.uid()));

-- customers may not change their e-mail, kind or active flag on the shared profile row (protect_profile_flags)
-- and may not read staff profiles: the existing self_or_owner_read policy already limits profiles to self.

-- ---------------------------------------------------------------- functions
create or replace function public.set_default_address(p_id uuid) returns void
language plpgsql security invoker set search_path = public as $$
begin
  if not exists (select 1 from public.customer_addresses where id = p_id and user_id = auth.uid()) then
    raise exception 'Address not found' using errcode = 'P0002';
  end if;
  update public.customer_addresses set is_default = false where user_id = auth.uid() and is_default and id <> p_id;
  update public.customer_addresses set is_default = true where id = p_id;
end $$;

-- Replaces the signed-in customer's wishlist with the given products (used to merge a guest wishlist after login).
create or replace function public.sync_wishlist(p_product_ids uuid[]) returns uuid[]
language plpgsql security invoker set search_path = public as $$
declare wid uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  insert into public.wishlists (user_id) values (auth.uid()) on conflict (user_id) do nothing;
  select id into wid from public.wishlists where user_id = auth.uid();
  delete from public.wishlist_items where wishlist_id = wid and not (product_id = any (coalesce(p_product_ids, '{}')));
  insert into public.wishlist_items (wishlist_id, product_id)
    select wid, p.id from public.public_products p where p.id = any (coalesce(p_product_ids, '{}'))
    on conflict do nothing;
  return array(select product_id from public.wishlist_items where wishlist_id = wid order by added_at);
end $$;

-- Saves (or replaces) one look: items is [{ "slot": "necklace", "product_id": "..." }, ...]
create or replace function public.save_look(p_client_id text, p_name text, p_items jsonb) returns uuid
language plpgsql security invoker set search_path = public as $$
declare lid uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  insert into public.saved_looks (user_id, client_id, name) values (auth.uid(), p_client_id, coalesce(nullif(btrim(p_name), ''), 'My look'))
  on conflict (user_id, client_id) do update set name = excluded.name
  returning id into lid;
  delete from public.saved_look_items where look_id = lid;
  insert into public.saved_look_items (look_id, slot, product_id)
    select lid, i ->> 'slot', (i ->> 'product_id')::uuid from jsonb_array_elements(coalesce(p_items, '[]')) i
    where exists (select 1 from public.public_products p where p.id = (i ->> 'product_id')::uuid)
    on conflict do nothing;
  return lid;
end $$;

-- DPDP-style privacy tools: the customer can see everything stored about them and ask for deletion.
create or replace function public.request_account_deletion() returns void
language plpgsql security invoker set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  update public.customer_profiles set deletion_requested_at = now() where user_id = auth.uid();
  perform public.write_audit('customer.deletion_request', 'customer_profiles', auth.uid()::text, null, null);
end $$;
-- write_audit is not callable from the API; allow this one function to use it
alter function public.request_account_deletion() security definer;

create or replace function public.my_data() returns jsonb
language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'profile', (select to_jsonb(c) - 'user_id' from public.customer_profiles c where c.user_id = auth.uid()),
    'email', (select email from public.profiles where id = auth.uid()),
    'addresses', coalesce((select jsonb_agg(to_jsonb(a) - 'user_id') from public.customer_addresses a where a.user_id = auth.uid()), '[]'),
    'wishlist', coalesce((select jsonb_agg(wi.product_id) from public.wishlist_items wi join public.wishlists w on w.id = wi.wishlist_id where w.user_id = auth.uid()), '[]'),
    'saved_looks', coalesce((select jsonb_agg(jsonb_build_object('name', l.name, 'created_at', l.created_at)) from public.saved_looks l where l.user_id = auth.uid()), '[]')
  )
$$;

revoke all on function public.set_default_address(uuid), public.sync_wishlist(uuid[]), public.save_look(text, text, jsonb),
  public.request_account_deletion(), public.my_data() from public, anon;
grant execute on function public.set_default_address(uuid), public.sync_wishlist(uuid[]), public.save_look(text, text, jsonb),
  public.request_account_deletion(), public.my_data() to authenticated;

-- product ids for the website (the catalogue view exposes them already); nothing else is opened to anon.
