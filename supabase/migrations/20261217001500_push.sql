-- Firebase Cloud Messaging (free) push notifications, opt-in only:
--  - a shopper can ask for updates about one order on their device (from the order's secret link);
--  - staff can turn on new-order alerts on their device.
-- Messages are queued in push_outbox and sent by the `push-send` Edge Function (FCM HTTP v1). Nothing is sent until
-- private.settings push_enabled = 'true' (after the owner adds the Firebase service account to Supabase).
-- No marketing: only updates about orders the person asked for.

create table public.push_devices (
  id uuid primary key default gen_random_uuid(),
  token text not null check (length(token) between 20 and 4096 and token ~ '^[A-Za-z0-9_:\-]+$'),
  order_id uuid references public.orders (id) on delete cascade,
  staff_user uuid references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  check ((order_id is null) <> (staff_user is null)),
  unique (token, order_id),
  unique (token, staff_user)
);
alter table public.push_devices enable row level security;
revoke all on public.push_devices from anon, authenticated;

create table public.push_outbox (
  id bigint generated always as identity primary key,
  token text not null,
  title text not null,
  body text not null,
  link text not null,
  created_at timestamptz not null default now(),
  attempts int not null default 0
);
alter table public.push_outbox enable row level security;
revoke all on public.push_outbox from anon, authenticated;

insert into private.settings (key, value) values ('push_enabled', 'false'), ('push_url', '') on conflict do nothing;

-- ---------------------------------------------------------------- opting in and out
create or replace function public.push_subscribe_order(p_token text, p_order_token text) returns boolean
language plpgsql security definer set search_path = public as $$
declare o uuid;
begin
  if coalesce(p_order_token, '') !~ '^[0-9a-f]{48}$' then return false; end if;
  select id into o from public.orders where public_token = p_order_token;
  if o is null then return false; end if;
  if (select count(*) from public.push_devices where order_id = o) >= 5 then
    raise exception 'Updates are already on for 5 devices for this order' using errcode = '22023';
  end if;
  insert into public.push_devices (token, order_id) values (p_token, o) on conflict do nothing;
  return true;
end $$;

create or replace function public.push_unsubscribe(p_token text, p_order_token text default null) returns void
language sql security definer set search_path = public as $$
  delete from public.push_devices d
  where d.token = p_token
    and (p_order_token is null and d.staff_user = auth.uid()
         or d.order_id = (select id from public.orders where public_token = p_order_token and p_order_token ~ '^[0-9a-f]{48}$'))
$$;

create or replace function public.push_subscribe_staff(p_token text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_role('owner', 'inventory_manager', 'viewer') then raise exception 'Not allowed' using errcode = '42501'; end if;
  insert into public.push_devices (token, staff_user) values (p_token, auth.uid()) on conflict do nothing;
end $$;

create or replace function public.push_state(p_token text, p_order_token text default null) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.push_devices d where d.token = p_token and
    (p_order_token is null and d.staff_user = auth.uid() or d.order_id = (select id from public.orders where public_token = p_order_token and p_order_token ~ '^[0-9a-f]{48}$')))
$$;

revoke execute on function public.push_subscribe_order(text, text), public.push_unsubscribe(text, text), public.push_state(text, text) from public;
grant execute on function public.push_subscribe_order(text, text), public.push_unsubscribe(text, text), public.push_state(text, text) to anon, authenticated;
revoke execute on function public.push_subscribe_staff(text) from public, anon;
grant execute on function public.push_subscribe_staff(text) to authenticated;

-- ---------------------------------------------------------------- queueing (and waking the sender)
create or replace function public.push_wake() returns void
language plpgsql security definer set search_path = public, private as $$
declare u text := (select value from private.settings where key = 'push_url');
begin
  if coalesce((select value from private.settings where key = 'push_enabled'), 'false') <> 'true' or coalesce(u, '') = '' then return; end if;
  if to_regproc('net.http_post') is not null then
    execute 'select net.http_post(url := $1, body := ''{}''::jsonb, headers := ''{"Content-Type":"application/json"}''::jsonb)' using u;
  end if;
end $$;
revoke execute on function public.push_wake() from public, anon, authenticated;

create or replace function public.push_on_order_event() returns trigger
language plpgsql security definer set search_path = public as $$
declare o public.orders;
begin
  if not new.visible_to_customer or new.kind = 'placed' then return new; end if;
  select * into o from public.orders where id = new.order_id;
  insert into public.push_outbox (token, title, body, link)
  select d.token, 'Order ' || o.order_number,
         left(coalesce(nullif(new.note, ''), 'Status: ' || replace(coalesce(new.to_status::text, ''), '_', ' ')), 180),
         '/#/order/' || o.public_token
  from public.push_devices d where d.order_id = o.id;
  if found then perform public.push_wake(); end if;
  return new;
end $$;
create trigger order_events_push after insert on public.order_events for each row execute function public.push_on_order_event();

create or replace function public.push_on_new_order() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.push_outbox (token, title, body, link)
  select d.token, 'New order ' || new.order_number,
         '₹' || to_char(new.total_minor / 100.0, 'FM99,99,99,990') || ' · ' || replace(new.payment_method::text, '_manual', ''),
         '/#/admin/orders'
  from public.push_devices d where d.staff_user is not null;
  if found then perform public.push_wake(); end if;
  return new;
end $$;
create trigger orders_push after insert on public.orders for each row execute function public.push_on_new_order();

revoke execute on function public.push_on_order_event(), public.push_on_new_order() from public, anon, authenticated;
