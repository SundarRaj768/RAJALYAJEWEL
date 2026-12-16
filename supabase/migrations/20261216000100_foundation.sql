-- Foundation: extensions, enums, shared helpers, staff profiles, roles, audit log.
-- Monetary values everywhere are integer minor units (paise) in bigint columns.

create extension if not exists pgcrypto;

create type public.app_role as enum ('owner', 'product_manager', 'inventory_manager', 'viewer');
create type public.product_status as enum ('draft', 'active', 'inactive', 'archived');
create type public.stock_txn_type as enum ('opening', 'received', 'adjustment', 'damaged', 'reserved', 'released', 'returned');
create type public.publish_state as enum ('draft', 'published');

-- updated_at / updated_by on every write
create or replace function public.touch_row() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  if to_jsonb(new) ? 'updated_by' then
    new.updated_by := coalesce(auth.uid(), new.updated_by);
  end if;
  return new;
end $$;

-- Staff profiles (one per auth user). `kind` leaves room for customer accounts later.
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text not null default '' check (length(full_name) <= 120),
  kind text not null default 'staff' check (kind in ('staff', 'customer')),
  is_active boolean not null default true,
  mfa_required boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger profiles_touch before update on public.profiles for each row execute function public.touch_row();

-- One role per staff member.
create table public.user_roles (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  role public.app_role not null,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create trigger user_roles_touch before update on public.user_roles for each row execute function public.touch_row();

-- Role helpers (SECURITY DEFINER so policies can call them without recursion).
create or replace function public.current_app_role() returns public.app_role
language sql stable security definer set search_path = public as $$
  select ur.role
  from public.user_roles ur
  join public.profiles p on p.id = ur.user_id
  where ur.user_id = auth.uid() and p.is_active and p.kind = 'staff'
$$;

create or replace function public.has_role(variadic roles public.app_role[]) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.current_app_role() = any (roles), false)
$$;

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select public.current_app_role() is not null
$$;

-- The last owner cannot be demoted or removed.
create or replace function public.keep_one_owner() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (tg_op = 'DELETE' and old.role = 'owner') or (tg_op = 'UPDATE' and old.role = 'owner' and new.role <> 'owner') then
    if (select count(*) from public.user_roles where role = 'owner' and user_id <> old.user_id) = 0 then
      raise exception 'At least one owner is required' using errcode = '23514';
    end if;
  end if;
  return coalesce(new, old);
end $$;
create trigger user_roles_keep_owner before update or delete on public.user_roles for each row execute function public.keep_one_owner();

-- Audit log: written only by triggers and SECURITY DEFINER functions.
create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid,
  actor_email text,
  action text not null,
  entity text not null,
  entity_id text,
  old_value jsonb,
  new_value jsonb,
  -- clock time, so several changes in one transaction keep their order
  created_at timestamptz not null default clock_timestamp()
);
create index audit_logs_created_idx on public.audit_logs (created_at desc);
create index audit_logs_entity_idx on public.audit_logs (entity, entity_id);

create or replace function public.write_audit(p_action text, p_entity text, p_entity_id text, p_old jsonb, p_new jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.audit_logs (actor_id, actor_email, action, entity, entity_id, old_value, new_value)
  values (auth.uid(), (select email from public.profiles where id = auth.uid()), p_action, p_entity, p_entity_id, p_old, p_new);
end $$;
revoke all on function public.write_audit(text, text, text, jsonb, jsonb) from public, anon, authenticated;

-- Generic row audit. Names product actions (publish, archive, price change) for the owner's log.
create or replace function public.audit_row() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  o jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) else null end;
  n jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) else null end;
  act text := tg_table_name || '.' || lower(tg_op);
  rid text := coalesce(n ->> 'id', o ->> 'id', n ->> 'product_id', o ->> 'product_id', n ->> 'user_id', o ->> 'user_id');
begin
  if tg_op = 'UPDATE' and o - 'updated_at' - 'updated_by' = n - 'updated_at' - 'updated_by' then
    return new; -- nothing meaningful changed
  end if;
  if tg_table_name = 'products' and tg_op = 'INSERT' then act := 'product.create';
  elsif tg_table_name = 'products' and tg_op = 'UPDATE' then
    if o ->> 'status' is distinct from n ->> 'status' then
      act := case n ->> 'status' when 'active' then 'product.publish' when 'archived' then 'product.archive' else 'product.status' end;
    elsif (o ->> 'price_minor', o ->> 'mrp_minor', o ->> 'promo_price_minor', o ->> 'promo_starts_at', o ->> 'promo_ends_at', o ->> 'tax_rate_bp')
          is distinct from (n ->> 'price_minor', n ->> 'mrp_minor', n ->> 'promo_price_minor', n ->> 'promo_starts_at', n ->> 'promo_ends_at', n ->> 'tax_rate_bp') then
      act := 'product.price_change';
    else act := 'product.update';
    end if;
  elsif tg_table_name = 'product_costs' then act := 'product.cost_change';
  elsif tg_table_name = 'user_roles' then act := 'user.role_' || lower(tg_op);
  end if;
  perform public.write_audit(act, tg_table_name, rid, o, n);
  return coalesce(new, old);
end $$;

create trigger user_roles_audit after insert or update or delete on public.user_roles for each row execute function public.audit_row();
