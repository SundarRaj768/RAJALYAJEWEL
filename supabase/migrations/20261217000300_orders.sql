-- Phase 4.3: orders, order numbers and stock reservation.
-- Orders are only created by place_order(), which prices the bag again with quote_cart(),
-- locks the stock rows and reserves the pieces. Nothing here marks an order as paid.

alter type public.stock_txn_type add value if not exists 'sold';

create type public.order_status as enum ('pending_payment', 'confirmed', 'packed', 'shipped', 'delivered', 'cancelled');
create type public.payment_status as enum ('unpaid', 'pending_verification', 'paid', 'refunded', 'failed');

-- owner settings for orders
alter table public.checkout_settings
  add column order_prefix text not null default 'ORD' check (order_prefix ~ '^[A-Z]{2,5}$'),
  add column reservation_minutes int not null default 30 check (reservation_minutes between 5 and 1440);

create table public.order_counters (
  year int primary key,
  last_number int not null default 0
);
alter table public.order_counters enable row level security;
revoke all on public.order_counters from anon, authenticated;

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  -- the link to an order (the order number alone never opens one)
  public_token text not null unique check (public_token ~ '^[0-9a-f]{48}$'),
  idempotency_key text not null unique check (length(idempotency_key) between 8 and 80),
  user_id uuid references auth.users (id) on delete set null,
  status public.order_status not null default 'pending_payment',
  payment_status public.payment_status not null default 'unpaid',
  contact_name text not null check (length(btrim(contact_name)) between 1 and 120 and contact_name !~ '[<>]'),
  contact_email text not null check (contact_email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' and length(contact_email) <= 200),
  contact_phone text not null check (contact_phone ~ '^\+?[0-9][0-9 ]{8,16}$'),
  shipping_address jsonb not null,
  subtotal_minor bigint not null check (subtotal_minor >= 0),
  shipping_minor bigint not null check (shipping_minor >= 0),
  tax_minor bigint check (tax_minor is null or tax_minor >= 0),
  tax_included boolean not null default false,
  total_minor bigint not null check (total_minor >= 0),
  currency text not null default 'INR' check (currency = 'INR'),
  reservation_expires_at timestamptz,
  cancel_reason text not null default '' check (length(cancel_reason) <= 300),
  placed_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index orders_user_idx on public.orders (user_id, placed_at desc);
create index orders_status_idx on public.orders (status, placed_at desc);
create index orders_email_idx on public.orders (lower(contact_email), placed_at desc);
create trigger orders_touch before update on public.orders for each row execute function public.touch_row();

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  product_id uuid references public.products (id) on delete set null,
  sku text not null,
  name text not null,
  unit_price_minor bigint not null check (unit_price_minor >= 0),
  quantity int not null check (quantity between 1 and 9),
  line_total_minor bigint not null check (line_total_minor = unit_price_minor * quantity),
  tax_rate_bp int not null default 0,
  -- pieces held from stock for this line (made-to-order pieces hold nothing)
  reserved_qty int not null default 0 check (reserved_qty between 0 and quantity)
);
create index order_items_order_idx on public.order_items (order_id);

create table public.order_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  at timestamptz not null default clock_timestamp(),
  kind text not null check (kind in ('placed', 'status', 'note', 'expired')),
  to_status public.order_status,
  note text not null default '' check (length(note) <= 500 and note !~ '[<>]'),
  visible_to_customer boolean not null default true,
  actor uuid default auth.uid()
);
create index order_events_order_idx on public.order_events (order_id, at);

-- ---------------------------------------------------------------- access
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_events enable row level security;
revoke all on public.orders, public.order_items, public.order_events from anon;
revoke insert, update, delete on public.orders, public.order_items, public.order_events from authenticated;

-- customers read their own orders; staff who handle orders read all (product managers do not see customers' addresses)
create policy own_or_staff_read on public.orders for select to authenticated
  using (user_id = auth.uid() or public.has_role('owner', 'inventory_manager', 'viewer'));
create policy own_or_staff_read on public.order_items for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id and (o.user_id = auth.uid() or public.has_role('owner', 'inventory_manager', 'viewer'))));
create policy own_or_staff_read on public.order_events for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id and (
    (o.user_id = auth.uid() and visible_to_customer) or public.has_role('owner', 'inventory_manager', 'viewer'))));

-- ---------------------------------------------------------------- stock movements for orders (not callable from the API)
create or replace function public.order_stock(p_product_id uuid, p_type public.stock_txn_type, p_quantity int, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare
  inv public.inventory;
  d_on int := 0; d_res int := 0;
begin
  if p_quantity <= 0 then return; end if;
  insert into public.inventory (product_id) values (p_product_id) on conflict do nothing;
  select * into inv from public.inventory where product_id = p_product_id and variant_id is null for update;
  case p_type::text
    when 'reserved' then d_res := p_quantity;
    when 'released' then d_res := -p_quantity;
    when 'sold' then d_on := -p_quantity; d_res := -p_quantity;
    else raise exception 'Unsupported order stock movement %', p_type;
  end case;
  if inv.on_hand + d_on < 0 or inv.reserved + d_res < 0 or inv.reserved + d_res > inv.on_hand + d_on then
    raise exception 'Not enough stock' using errcode = '23514';
  end if;
  update public.inventory set on_hand = on_hand + d_on, reserved = reserved + d_res, updated_at = now() where id = inv.id returning * into inv;
  insert into public.inventory_transactions (product_id, txn_type, quantity, on_hand_after, reserved_after, reason)
  values (p_product_id, p_type, case when p_type::text = 'reserved' then p_quantity else -p_quantity end, inv.on_hand, inv.reserved, left(p_reason, 300));
end $$;
revoke execute on function public.order_stock(uuid, public.stock_txn_type, int, text) from public, anon, authenticated;

-- Unpaid orders whose hold has run out are cancelled and their pieces go back on sale.
create or replace function public.expire_unpaid_orders() returns int
language plpgsql security definer set search_path = public as $$
declare
  o record;
  it record;
  n int := 0;
begin
  for o in select id, order_number from public.orders
           where status = 'pending_payment' and payment_status = 'unpaid' and reservation_expires_at < now()
           order by placed_at for update skip locked
  loop
    for it in select product_id, reserved_qty from public.order_items where order_id = o.id and reserved_qty > 0 and product_id is not null order by product_id loop
      perform public.order_stock(it.product_id, 'released', it.reserved_qty, 'Order ' || o.order_number || ' expired unpaid');
    end loop;
    update public.order_items set reserved_qty = 0 where order_id = o.id;
    update public.orders set status = 'cancelled', cancel_reason = 'Payment was not received in time', reservation_expires_at = null where id = o.id;
    insert into public.order_events (order_id, kind, to_status, note, actor) values (o.id, 'expired', 'cancelled', 'Payment was not received in time; the pieces were released.', null);
    n := n + 1;
  end loop;
  return n;
end $$;

-- ---------------------------------------------------------------- placing an order
-- p_items  : [{ "product_id": "<uuid>", "quantity": 1 }]
-- p_contact: { "full_name", "email", "phone" }   (a signed-in customer's email comes from their login)
-- p_address: { label, full_name, phone, line1, line2, landmark, city, district, state, pincode }
create or replace function public.place_order(p_items jsonb, p_contact jsonb, p_address jsonb, p_expected_total bigint, p_key text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  s public.checkout_settings;
  q jsonb;
  ln jsonb;
  existing public.orders;
  v_oid uuid;
  num int;
  yr int := extract(year from (now() at time zone 'Asia/Kolkata'))::int;
  v_number text;
  token text := left(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 48);
  v_email text;
  addr jsonb;
  inv public.inventory;
  mto boolean;
  avail int;
  qty int;
  errs jsonb := '{}';
begin
  if coalesce(length(p_key), 0) not between 8 and 80 then
    return jsonb_build_object('ok', false, 'reason', 'invalid', 'message', 'Please reload the page and try again');
  end if;

  -- contact: a signed-in customer's email is their login email
  if auth.uid() is not null then
    select p.email into v_email from public.profiles p where p.id = auth.uid();
  else
    v_email := lower(btrim(coalesce(p_contact ->> 'email', '')));
  end if;

  -- a double tap or a retry returns the same order
  select * into existing from public.orders where idempotency_key = p_key;
  if found then
    if lower(existing.contact_email) = lower(coalesce(v_email, '')) then
      return jsonb_build_object('ok', true, 'order_number', existing.order_number, 'token', existing.public_token);
    end if;
    return jsonb_build_object('ok', false, 'reason', 'invalid', 'message', 'Please reload the page and try again');
  end if;

  perform public.expire_unpaid_orders();

  if length(btrim(coalesce(p_contact ->> 'full_name', ''))) not between 1 and 120 or (p_contact ->> 'full_name') ~ '[<>]' then errs := errs || '{"full_name": "Enter your name"}'; end if;
  if coalesce(v_email, '') !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then errs := errs || '{"email": "Enter a valid email"}'; end if;
  if coalesce(p_contact ->> 'phone', '') !~ '^\+?[0-9][0-9 ]{8,16}$' then errs := errs || '{"phone": "Enter a 10-digit mobile number"}'; end if;
  if length(btrim(coalesce(p_address ->> 'full_name', ''))) not between 1 and 120 then errs := errs || '{"address.full_name": "Enter the name for delivery"}'; end if;
  if coalesce(p_address ->> 'phone', '') !~ '^\+?[0-9][0-9 ]{8,16}$' then errs := errs || '{"address.phone": "Enter a 10-digit mobile number"}'; end if;
  if length(btrim(coalesce(p_address ->> 'line1', ''))) not between 3 and 200 then errs := errs || '{"address.line1": "Enter the house number and street"}'; end if;
  if length(btrim(coalesce(p_address ->> 'city', ''))) not between 2 and 80 then errs := errs || '{"address.city": "Enter the city or town"}'; end if;
  if length(btrim(coalesce(p_address ->> 'state', ''))) not between 2 and 60 then errs := errs || '{"address.state": "Choose the state"}'; end if;
  if coalesce(p_address ->> 'pincode', '') !~ '^[1-9][0-9]{5}$' then errs := errs || '{"address.pincode": "Enter a 6-digit PIN code"}'; end if;
  if concat(p_address ->> 'full_name', p_address ->> 'line1', p_address ->> 'line2', p_address ->> 'landmark', p_address ->> 'city', p_address ->> 'district', p_address ->> 'state') ~ '[<>]' then
    errs := errs || '{"address.line1": "Remove < and > characters"}';
  end if;
  if errs <> '{}' then
    return jsonb_build_object('ok', false, 'reason', 'invalid', 'message', 'Please check your details', 'fields', errs);
  end if;

  -- a few unpaid orders at a time per shopper, so stock cannot be held by spam
  if (select count(*) from public.orders where status = 'pending_payment' and lower(contact_email) = lower(v_email) and placed_at > now() - interval '1 hour') >= 3 then
    return jsonb_build_object('ok', false, 'reason', 'too_many_pending', 'message', 'You already have unpaid orders waiting. Please complete or wait for them before placing another.');
  end if;

  -- price again on the server
  q := public.quote_cart((select coalesce(jsonb_agg(jsonb_build_object('product_id', i ->> 'product_id', 'quantity', i -> 'quantity')), '[]') from jsonb_array_elements(coalesce(p_items, '[]')) i),
                         p_address ->> 'state');
  if not (q ->> 'can_checkout')::boolean then
    return jsonb_build_object('ok', false, 'reason', 'quote', 'message', 'Your bag needs a look before ordering', 'quote', q);
  end if;
  if (q ->> 'total_minor')::bigint <> p_expected_total then
    return jsonb_build_object('ok', false, 'reason', 'total_changed', 'message', 'The total has changed. Please check it before ordering.', 'quote', q);
  end if;

  select * into s from public.checkout_settings where id = 1;
  addr := jsonb_build_object('label', left(coalesce(p_address ->> 'label', ''), 30), 'full_name', btrim(p_address ->> 'full_name'), 'phone', btrim(p_address ->> 'phone'),
    'line1', btrim(p_address ->> 'line1'), 'line2', left(coalesce(p_address ->> 'line2', ''), 200), 'landmark', left(coalesce(p_address ->> 'landmark', ''), 120),
    'city', btrim(p_address ->> 'city'), 'district', left(coalesce(p_address ->> 'district', ''), 80), 'state', btrim(p_address ->> 'state'),
    'pincode', p_address ->> 'pincode', 'country', 'IN');

  insert into public.order_counters (year, last_number) values (yr, 1)
    on conflict (year) do update set last_number = public.order_counters.last_number + 1
    returning last_number into num;
  v_number := s.order_prefix || '-' || yr || '-' || lpad(num::text, 6, '0');

  insert into public.orders (order_number, public_token, idempotency_key, user_id, contact_name, contact_email, contact_phone, shipping_address,
    subtotal_minor, shipping_minor, tax_minor, tax_included, total_minor, reservation_expires_at)
  values (v_number, token, p_key, auth.uid(), btrim(p_contact ->> 'full_name'), v_email, btrim(p_contact ->> 'phone'), addr,
    (q ->> 'subtotal_minor')::bigint, (q ->> 'shipping_minor')::bigint, (q ->> 'tax_minor')::bigint, (q ->> 'tax_included')::boolean, (q ->> 'total_minor')::bigint,
    now() + make_interval(mins => s.reservation_minutes))
  returning id into v_oid;

  -- lock stock in a fixed order, check again and hold the pieces
  for ln in select l from jsonb_array_elements(q -> 'lines') l order by l ->> 'product_id' loop
    qty := (ln ->> 'quantity')::int;
    select * into inv from public.inventory where product_id = (ln ->> 'product_id')::uuid and variant_id is null for update;
    select made_to_order into mto from public.products where id = (ln ->> 'product_id')::uuid;
    avail := coalesce(inv.on_hand - inv.reserved, 0);
    if not mto and avail < qty then
      raise exception 'stock_changed' using errcode = 'P0001';
    end if;
    insert into public.order_items (order_id, product_id, sku, name, unit_price_minor, quantity, line_total_minor, tax_rate_bp, reserved_qty)
    select v_oid, p.id, p.sku, p.name, (ln ->> 'unit_price_minor')::bigint, qty, (ln ->> 'line_total_minor')::bigint, p.tax_rate_bp,
           least(qty, greatest(avail, 0))
    from public.products p where p.id = (ln ->> 'product_id')::uuid;
    perform public.order_stock((ln ->> 'product_id')::uuid, 'reserved', least(qty, greatest(avail, 0)), 'Order ' || v_number);
  end loop;

  insert into public.order_events (order_id, kind, to_status, note) values (v_oid, 'placed', 'pending_payment', 'Order placed');
  perform public.write_audit('order.placed', 'orders', v_oid::text, null, jsonb_build_object('order_number', v_number, 'total_minor', q -> 'total_minor'));
  return jsonb_build_object('ok', true, 'order_number', v_number, 'token', token);
exception
  when raise_exception then
    if sqlerrm = 'stock_changed' then
      return jsonb_build_object('ok', false, 'reason', 'stock_changed', 'message', 'Someone has just bought one of these pieces. Please check your bag.',
        'quote', public.quote_cart(p_items, p_address ->> 'state'));
    end if;
    raise;
end $$;

-- ---------------------------------------------------------------- reading an order by its link
create or replace function public.order_json(p_id uuid, p_staff boolean) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'order_number', o.order_number, 'token', o.public_token, 'status', o.status, 'payment_status', o.payment_status,
    'placed_at', o.placed_at, 'reservation_expires_at', o.reservation_expires_at,
    'contact', jsonb_build_object('full_name', o.contact_name, 'email', o.contact_email, 'phone', o.contact_phone),
    'address', o.shipping_address - 'country',
    'items', coalesce((select jsonb_agg(jsonb_build_object('product_id', i.product_id, 'sku', i.sku, 'name', i.name, 'unit_price_minor', i.unit_price_minor,
                'quantity', i.quantity, 'line_total_minor', i.line_total_minor) order by i.name) from public.order_items i where i.order_id = o.id), '[]'),
    'subtotal_minor', o.subtotal_minor, 'shipping_minor', o.shipping_minor, 'tax_minor', o.tax_minor, 'tax_included', o.tax_included, 'total_minor', o.total_minor,
    'events', coalesce((select jsonb_agg(jsonb_build_object('at', e.at, 'kind', e.kind, 'to_status', e.to_status, 'note', e.note) order by e.at)
                from public.order_events e where e.order_id = o.id and (p_staff or e.visible_to_customer)), '[]')
  ) || case when p_staff then jsonb_build_object('id', o.id, 'user_id', o.user_id, 'cancel_reason', o.cancel_reason) else '{}'::jsonb end
  from public.orders o where o.id = p_id
$$;
revoke execute on function public.order_json(uuid, boolean) from public, anon, authenticated;

create or replace function public.get_order(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_id uuid;
begin
  if coalesce(p_token, '') !~ '^[0-9a-f]{48}$' then return null; end if;
  select id into v_id from public.orders where public_token = p_token;
  if v_id is null then return null; end if;
  return public.order_json(v_id, false);
end $$;

-- ---------------------------------------------------------------- staff: moving an order along
create or replace function public.set_order_status(p_order uuid, p_to public.order_status, p_note text default '')
returns void language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  it record;
  allowed boolean;
begin
  if not public.has_role('owner', 'inventory_manager') then
    raise exception 'Not allowed to change orders' using errcode = '42501';
  end if;
  if coalesce(p_note, '') ~ '[<>]' or length(coalesce(p_note, '')) > 500 then
    raise exception 'Notes cannot contain < or > and must be under 500 characters' using errcode = '22023';
  end if;
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'Order not found' using errcode = 'P0002'; end if;
  allowed := case o.status
    when 'pending_payment' then p_to in ('confirmed', 'cancelled')
    when 'confirmed' then p_to in ('packed', 'cancelled')
    when 'packed' then p_to in ('shipped', 'cancelled')
    when 'shipped' then p_to = 'delivered'
    else false end;
  if not allowed then
    raise exception 'An order that is % cannot become %', o.status, p_to using errcode = '22023';
  end if;
  if p_to = 'cancelled' and length(btrim(coalesce(p_note, ''))) < 3 then
    raise exception 'Give a reason for cancelling' using errcode = '22023';
  end if;

  if p_to = 'cancelled' then
    for it in select product_id, reserved_qty from public.order_items where order_id = o.id and reserved_qty > 0 and product_id is not null order by product_id loop
      perform public.order_stock(it.product_id, 'released', it.reserved_qty, 'Order ' || o.order_number || ' cancelled');
    end loop;
    update public.order_items set reserved_qty = 0 where order_id = o.id;
  elsif p_to = 'shipped' then
    for it in select product_id, reserved_qty from public.order_items where order_id = o.id and reserved_qty > 0 and product_id is not null order by product_id loop
      perform public.order_stock(it.product_id, 'sold', it.reserved_qty, 'Order ' || o.order_number || ' shipped');
    end loop;
    update public.order_items set reserved_qty = 0 where order_id = o.id;
  end if;

  update public.orders set status = p_to,
    reservation_expires_at = case when p_to = 'pending_payment' then reservation_expires_at else null end,
    cancel_reason = case when p_to = 'cancelled' then btrim(p_note) else cancel_reason end
  where id = o.id;
  insert into public.order_events (order_id, kind, to_status, note) values (o.id, 'status', p_to, btrim(coalesce(p_note, '')));
  perform public.write_audit('order.' || p_to, 'orders', o.id::text, jsonb_build_object('status', o.status), jsonb_build_object('status', p_to, 'note', p_note));
end $$;

create or replace function public.admin_order(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_role('owner', 'inventory_manager', 'viewer') then
    raise exception 'Not allowed to see orders' using errcode = '42501';
  end if;
  return public.order_json(p_order, true);
end $$;

revoke all on function public.place_order(jsonb, jsonb, jsonb, bigint, text), public.get_order(text),
  public.set_order_status(uuid, public.order_status, text), public.admin_order(uuid), public.expire_unpaid_orders() from public;
-- Supabase grants new functions to anon by default: staff-only ones are taken back explicitly
revoke execute on function public.set_order_status(uuid, public.order_status, text), public.admin_order(uuid), public.expire_unpaid_orders() from anon;
grant execute on function public.place_order(jsonb, jsonb, jsonb, bigint, text), public.get_order(text) to anon, authenticated;
grant execute on function public.set_order_status(uuid, public.order_status, text), public.admin_order(uuid), public.expire_unpaid_orders() to authenticated;

-- the customer's data download now includes their orders
create or replace function public.my_data() returns jsonb
language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'profile', (select to_jsonb(c) - 'user_id' from public.customer_profiles c where c.user_id = auth.uid()),
    'email', (select email from public.profiles where id = auth.uid()),
    'addresses', coalesce((select jsonb_agg(to_jsonb(a) - 'user_id') from public.customer_addresses a where a.user_id = auth.uid()), '[]'),
    'wishlist', coalesce((select jsonb_agg(wi.product_id) from public.wishlist_items wi join public.wishlists w on w.id = wi.wishlist_id where w.user_id = auth.uid()), '[]'),
    'saved_looks', coalesce((select jsonb_agg(jsonb_build_object('name', l.name, 'created_at', l.created_at)) from public.saved_looks l where l.user_id = auth.uid()), '[]'),
    'orders', coalesce((select jsonb_agg(jsonb_build_object('order_number', o.order_number, 'placed_at', o.placed_at, 'status', o.status,
                'total_minor', o.total_minor, 'contact_email', o.contact_email, 'contact_phone', o.contact_phone, 'shipping_address', o.shipping_address) order by o.placed_at)
                from public.orders o where o.user_id = auth.uid()), '[]')
  )
$$;
