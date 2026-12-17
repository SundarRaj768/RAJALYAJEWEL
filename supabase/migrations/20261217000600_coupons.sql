-- Phase 4.7a: coupons. Worked out by the database at quote time and again when the order is placed;
-- the browser only sends the code. Same rules as src/domain/checkout.ts (tested against the same cases).

create table public.coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9]{3,20}$'),
  description text not null default '' check (length(description) <= 200 and description !~ '[<>]'),
  kind text not null check (kind in ('percent', 'fixed')),
  value bigint not null check (value > 0),
  min_order_minor bigint not null default 0 check (min_order_minor >= 0),
  max_discount_minor bigint check (max_discount_minor is null or max_discount_minor > 0),
  starts_at timestamptz,
  ends_at timestamptz,
  usage_limit int check (usage_limit is null or usage_limit > 0),
  per_customer_limit int check (per_customer_limit is null or per_customer_limit > 0),
  category_slugs text[] not null default '{}',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (kind <> 'percent' or value between 1 and 90),
  check (ends_at is null or starts_at is null or ends_at > starts_at)
);
create trigger coupons_touch before update on public.coupons for each row execute function public.touch_row();
create trigger coupons_audit after insert or update or delete on public.coupons for each row execute function public.audit_row();
alter table public.coupons enable row level security;
revoke all on public.coupons from anon;
-- codes are not listed publicly: shoppers can only try a code they were given
create policy staff_read on public.coupons for select to authenticated using (public.is_staff());
create policy owner_write on public.coupons for all to authenticated using (public.has_role('owner')) with check (public.has_role('owner'));

alter table public.orders
  add column coupon_code text,
  add column discount_minor bigint not null default 0 check (discount_minor >= 0);

create table public.coupon_redemptions (
  id uuid primary key default gen_random_uuid(),
  coupon_id uuid not null references public.coupons (id) on delete cascade,
  order_id uuid not null unique references public.orders (id) on delete cascade,
  email text not null,
  discount_minor bigint not null check (discount_minor >= 0),
  created_at timestamptz not null default now()
);
create index coupon_redemptions_coupon_idx on public.coupon_redemptions (coupon_id);
alter table public.coupon_redemptions enable row level security;
revoke all on public.coupon_redemptions from anon;
revoke insert, update, delete on public.coupon_redemptions from authenticated;
create policy staff_read on public.coupon_redemptions for select to authenticated using (public.is_staff());

-- uses that count: orders that were not cancelled
create or replace function public.coupon_used(p_coupon uuid, p_email text default null) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.coupon_redemptions r join public.orders o on o.id = r.order_id
  where r.coupon_id = p_coupon and o.status <> 'cancelled' and (p_email is null or lower(r.email) = lower(p_email))
$$;
revoke execute on function public.coupon_used(uuid, text) from public, anon, authenticated;

-- ---------------------------------------------------------------- pricing with an optional coupon
drop function public.quote_cart(jsonb, text);
create function public.quote_cart(p_items jsonb, p_state text default null, p_coupon text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  s public.public_checkout_settings;
  r record;
  p public.public_products;
  c public.coupons;
  lines jsonb := '[]';
  problems text[] := '{}';
  subtotal bigint := 0;
  tax_in bigint := 0;
  tax_add bigint := 0;
  shipping bigint;
  qty int;
  qty_ok boolean;
  line_total bigint;
  problem text;
  any_problem boolean := false;
  n_items int;
  totals bigint[] := '{}';
  rates int[] := '{}';
  cats text[] := '{}';
  eligible bigint[] := '{}';
  eligible_sum bigint := 0;
  discount bigint := 0;
  left_over bigint;
  share bigint;
  last_idx int := 0;
  coupon_problem text;
  coupon_out jsonb;
  after_discount bigint;
  k int;
begin
  select * into s from public.public_checkout_settings;
  if jsonb_typeof(coalesce(p_items, '[]')) <> 'array' then
    raise exception 'Items must be a list' using errcode = '22023';
  end if;
  n_items := jsonb_array_length(coalesce(p_items, '[]'));
  if n_items > 30 then problems := array_append(problems, 'too_many_lines'); end if;

  for r in
    with raw as (
      select ord, i ->> 'product_id' as pid,
        case when jsonb_typeof(i -> 'quantity') = 'number' and (i ->> 'quantity')::numeric = trunc((i ->> 'quantity')::numeric)
               and abs((i ->> 'quantity')::numeric) < 1000000 then (i ->> 'quantity')::int end as q,
        case when jsonb_typeof(i -> 'seen_price_minor') = 'number' then (i ->> 'seen_price_minor')::numeric::bigint end as seen
      from jsonb_array_elements(coalesce(p_items, '[]')) with ordinality as e(i, ord)
      where ord <= 30
    )
    select pid, min(ord) as first_ord,
      case when bool_and(q is not null) then sum(q)::int end as q,
      (array_agg(seen order by ord desc) filter (where seen is not null))[1] as seen
    from raw group by pid order by min(ord)
  loop
    p := null;
    if r.pid ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      select * into p from public.public_products where id = r.pid::uuid;
    end if;
    if p.id is null then
      lines := lines || jsonb_build_object('product_id', r.pid, 'name', '', 'sku', '', 'unit_price_minor', 0, 'quantity', coalesce(r.q, 0),
        'line_total_minor', 0, 'available', 0, 'problem', 'unavailable', 'previous_price_minor', null);
      totals := totals || 0::bigint; rates := rates || 0; cats := cats || null::text;
      any_problem := true;
      continue;
    end if;
    qty_ok := r.q is not null and r.q between 1 and 9;
    qty := case when qty_ok then r.q else 0 end;
    line_total := p.effective_price_minor * qty;
    problem := case
      when not qty_ok then 'bad_quantity'
      when not p.made_to_order and p.available <= 0 then 'out_of_stock'
      when not p.made_to_order and qty > p.available then 'not_enough_stock'
      when r.seen is not null and r.seen <> p.effective_price_minor then 'price_changed'
    end;
    if problem is not null then any_problem := true; end if;
    lines := lines || jsonb_build_object('product_id', p.id, 'name', p.name, 'sku', p.sku, 'unit_price_minor', p.effective_price_minor,
      'quantity', qty, 'line_total_minor', line_total, 'available', greatest(p.available, 0), 'problem', problem,
      'previous_price_minor', case when r.seen is not null and r.seen <> p.effective_price_minor then r.seen end);
    totals := totals || line_total; rates := rates || p.tax_rate_bp; cats := cats || p.category_slug;
    subtotal := subtotal + line_total;
  end loop;

  -- coupon
  if coalesce(btrim(p_coupon), '') <> '' then
    select * into c from public.coupons where code = upper(btrim(p_coupon));
    for k in 1 .. coalesce(array_length(totals, 1), 0) loop
      eligible := eligible || case when c.id is not null and (cardinality(c.category_slugs) = 0 or cats[k] = any (c.category_slugs)) then totals[k] else 0 end;
      if eligible[k] > 0 then last_idx := k; end if;
      eligible_sum := eligible_sum + eligible[k];
    end loop;
    coupon_problem := case
      when c.id is null or not c.is_active then 'invalid'
      when c.starts_at is not null and now() < c.starts_at then 'not_started'
      when c.ends_at is not null and now() > c.ends_at then 'expired'
      when c.usage_limit is not null and public.coupon_used(c.id) >= c.usage_limit then 'used_up'
      when eligible_sum = 0 then 'not_eligible'
      when subtotal < c.min_order_minor then 'min_order'
    end;
    if c.id is not null and coupon_problem is null then
      discount := case when c.kind = 'percent' then floor(eligible_sum * c.value / 100.0)::bigint else least(c.value, eligible_sum) end;
      if c.kind = 'percent' and c.max_discount_minor is not null then discount := least(discount, c.max_discount_minor); end if;
      left_over := discount;
      for k in 1 .. coalesce(array_length(totals, 1), 0) loop
        if eligible[k] > 0 then
          share := case when k = last_idx then left_over else floor(discount::numeric * eligible[k] / eligible_sum)::bigint end;
          totals[k] := totals[k] - share;
          left_over := left_over - share;
        end if;
      end loop;
    end if;
    coupon_out := jsonb_build_object('code', coalesce(c.code, upper(btrim(p_coupon))), 'discount_minor', discount, 'problem', coupon_problem);
  end if;

  if s.gst_registered then
    for k in 1 .. coalesce(array_length(totals, 1), 0) loop
      if s.prices_include_tax then tax_in := tax_in + round(totals[k] * rates[k]::numeric / (10000 + rates[k]));
      else tax_add := tax_add + round(totals[k] * rates[k]::numeric / 10000);
      end if;
    end loop;
  end if;
  after_discount := subtotal - discount;

  if jsonb_array_length(lines) = 0 then problems := array_append(problems, 'empty'); end if;
  if any_problem then problems := array_append(problems, 'line_problems'); end if;
  if not s.checkout_enabled then problems := array_append(problems, 'ordering_closed'); end if;
  if s.shipping_fee_minor is null then
    problems := array_append(problems, 'shipping_not_set');
  else
    shipping := case when s.free_shipping_above_minor is not null and after_discount >= s.free_shipping_above_minor then 0 else s.shipping_fee_minor end;
  end if;
  if coalesce(p_state, '') <> '' and cardinality(s.ship_states) > 0 and not (p_state = any (s.ship_states)) then
    problems := array_append(problems, 'state_not_served');
  end if;
  if jsonb_array_length(lines) > 0 and after_discount < s.min_order_minor then problems := array_append(problems, 'below_minimum'); end if;

  return jsonb_build_object(
    'lines', lines,
    'subtotal_minor', subtotal,
    'discount_minor', discount,
    'coupon', coupon_out,
    'shipping_minor', shipping,
    'tax_minor', case when s.gst_registered then case when s.prices_include_tax then tax_in else tax_add end end,
    'tax_included', s.gst_registered and s.prices_include_tax,
    'total_minor', after_discount + coalesce(shipping, 0) + case when s.gst_registered and not s.prices_include_tax then tax_add else 0 end,
    'problems', to_jsonb(problems),
    'can_checkout', cardinality(problems) = 0
  );
end $$;
revoke all on function public.quote_cart(jsonb, text, text) from public;
grant execute on function public.quote_cart(jsonb, text, text) to anon, authenticated;

-- ---------------------------------------------------------------- placing an order with a coupon
drop function public.place_order(jsonb, jsonb, jsonb, bigint, text, text);
create function public.place_order(p_items jsonb, p_contact jsonb, p_address jsonb, p_expected_total bigint, p_key text, p_payment_method text, p_coupon text default null)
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
  cod boolean := p_payment_method = 'cod';
  cp public.coupons;
begin
  if coalesce(length(p_key), 0) not between 8 and 80 then
    return jsonb_build_object('ok', false, 'reason', 'invalid', 'message', 'Please reload the page and try again');
  end if;

  if auth.uid() is not null then
    select p.email into v_email from public.profiles p where p.id = auth.uid();
  else
    v_email := lower(btrim(coalesce(p_contact ->> 'email', '')));
  end if;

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

  if (select count(*) from public.orders where status = 'pending_payment' and lower(contact_email) = lower(v_email) and placed_at > now() - interval '1 hour') >= 3 then
    return jsonb_build_object('ok', false, 'reason', 'too_many_pending', 'message', 'You already have unpaid orders waiting. Please complete or wait for them before placing another.');
  end if;

  q := public.quote_cart((select coalesce(jsonb_agg(jsonb_build_object('product_id', i ->> 'product_id', 'quantity', i -> 'quantity')), '[]') from jsonb_array_elements(coalesce(p_items, '[]')) i),
                         p_address ->> 'state', p_coupon);
  if q -> 'coupon' is not null and q -> 'coupon' ->> 'problem' is not null then
    return jsonb_build_object('ok', false, 'reason', 'coupon', 'message', 'The code ' || (q -> 'coupon' ->> 'code') || ' cannot be used: please remove it or try another.', 'quote', q);
  end if;
  if not (q ->> 'can_checkout')::boolean then
    return jsonb_build_object('ok', false, 'reason', 'quote', 'message', 'Your bag needs a look before ordering', 'quote', q);
  end if;
  if (q ->> 'total_minor')::bigint <> p_expected_total then
    return jsonb_build_object('ok', false, 'reason', 'total_changed', 'message', 'The total has changed. Please check it before ordering.', 'quote', q);
  end if;

  select * into s from public.checkout_settings where id = 1;
  if p_payment_method = 'cod' then
    if not s.cod_enabled then
      return jsonb_build_object('ok', false, 'reason', 'payment', 'message', 'Cash on delivery is not available. Please choose another way to pay.');
    end if;
    if s.cod_max_order_minor is not null and (q ->> 'total_minor')::bigint > s.cod_max_order_minor then
      return jsonb_build_object('ok', false, 'reason', 'payment', 'message', 'Cash on delivery is not available for this amount. Please choose another way to pay.');
    end if;
  elsif p_payment_method = 'upi_manual' then
    if not (s.upi_enabled and s.upi_id is not null) then
      return jsonb_build_object('ok', false, 'reason', 'payment', 'message', 'UPI payment is not available. Please choose another way to pay.');
    end if;
  else
    return jsonb_build_object('ok', false, 'reason', 'payment', 'message', 'Choose how you would like to pay.');
  end if;

  if q -> 'coupon' is not null then
    -- one at a time: lock the coupon, then check its limits with this shopper's email
    select * into cp from public.coupons where code = q -> 'coupon' ->> 'code' for update;
    if cp.usage_limit is not null and public.coupon_used(cp.id) >= cp.usage_limit then
      return jsonb_build_object('ok', false, 'reason', 'coupon', 'message', 'This code has just been fully used. Please remove it to continue.', 'quote', q);
    end if;
    if cp.per_customer_limit is not null and public.coupon_used(cp.id, v_email) >= cp.per_customer_limit then
      return jsonb_build_object('ok', false, 'reason', 'coupon', 'message', 'You have already used this code. Please remove it to continue.', 'quote', q);
    end if;
  end if;

  addr := jsonb_build_object('label', left(coalesce(p_address ->> 'label', ''), 30), 'full_name', btrim(p_address ->> 'full_name'), 'phone', btrim(p_address ->> 'phone'),
    'line1', btrim(p_address ->> 'line1'), 'line2', left(coalesce(p_address ->> 'line2', ''), 200), 'landmark', left(coalesce(p_address ->> 'landmark', ''), 120),
    'city', btrim(p_address ->> 'city'), 'district', left(coalesce(p_address ->> 'district', ''), 80), 'state', btrim(p_address ->> 'state'),
    'pincode', p_address ->> 'pincode', 'country', 'IN');

  insert into public.order_counters (year, last_number) values (yr, 1)
    on conflict (year) do update set last_number = public.order_counters.last_number + 1
    returning last_number into num;
  v_number := s.order_prefix || '-' || yr || '-' || lpad(num::text, 6, '0');

  -- cash on delivery: confirmed at once and held until it ships (paid only when the cash is collected)
  -- UPI: waits for payment and holds the pieces for the owner's hold time
  insert into public.orders (order_number, public_token, idempotency_key, user_id, contact_name, contact_email, contact_phone, shipping_address,
    subtotal_minor, shipping_minor, tax_minor, tax_included, total_minor, status, payment_method, reservation_expires_at, coupon_code, discount_minor)
  values (v_number, token, p_key, auth.uid(), btrim(p_contact ->> 'full_name'), v_email, btrim(p_contact ->> 'phone'), addr,
    (q ->> 'subtotal_minor')::bigint, (q ->> 'shipping_minor')::bigint, (q ->> 'tax_minor')::bigint, (q ->> 'tax_included')::boolean, (q ->> 'total_minor')::bigint,
    case when cod then 'confirmed' else 'pending_payment' end::public.order_status, p_payment_method::public.payment_method,
    case when cod then null else now() + make_interval(mins => s.reservation_minutes) end,
    q -> 'coupon' ->> 'code', (q ->> 'discount_minor')::bigint)
  returning id into v_oid;
  if cp.id is not null then
    insert into public.coupon_redemptions (coupon_id, order_id, email, discount_minor) values (cp.id, v_oid, v_email, (q ->> 'discount_minor')::bigint);
  end if;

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

  insert into public.order_events (order_id, kind, to_status, note)
  values (v_oid, 'placed', case when cod then 'confirmed' else 'pending_payment' end::public.order_status,
          case when cod then 'Order placed · cash on delivery' else 'Order placed · UPI' end);
  perform public.write_audit('order.placed', 'orders', v_oid::text, null, jsonb_build_object('order_number', v_number, 'total_minor', q -> 'total_minor', 'payment_method', p_payment_method));
  return jsonb_build_object('ok', true, 'order_number', v_number, 'token', token);
exception
  when raise_exception then
    if sqlerrm = 'stock_changed' then
      return jsonb_build_object('ok', false, 'reason', 'stock_changed', 'message', 'Someone has just bought one of these pieces. Please check your bag.',
        'quote', public.quote_cart(p_items, p_address ->> 'state', p_coupon));
    end if;
    raise;
end $$;


revoke all on function public.place_order(jsonb, jsonb, jsonb, bigint, text, text, text) from public;
grant execute on function public.place_order(jsonb, jsonb, jsonb, bigint, text, text, text) to anon, authenticated;

-- order views include the coupon
create or replace function public.order_json(p_id uuid, p_staff boolean) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'order_number', o.order_number, 'token', o.public_token, 'status', o.status, 'payment_status', o.payment_status,
    'payment_method', o.payment_method, 'payment_reference', o.payment_reference, 'payment_submitted_at', o.payment_submitted_at, 'paid_at', o.paid_at,
    'payment_note', o.payment_note,
    'placed_at', o.placed_at, 'reservation_expires_at', o.reservation_expires_at,
    'contact', jsonb_build_object('full_name', o.contact_name, 'email', o.contact_email, 'phone', o.contact_phone),
    'address', o.shipping_address - 'country',
    'items', coalesce((select jsonb_agg(jsonb_build_object('product_id', i.product_id, 'sku', i.sku, 'name', i.name, 'unit_price_minor', i.unit_price_minor,
                'quantity', i.quantity, 'line_total_minor', i.line_total_minor) order by i.name) from public.order_items i where i.order_id = o.id), '[]'),
    'subtotal_minor', o.subtotal_minor, 'discount_minor', o.discount_minor, 'coupon_code', o.coupon_code, 'shipping_minor', o.shipping_minor, 'tax_minor', o.tax_minor, 'tax_included', o.tax_included, 'total_minor', o.total_minor,
    'events', coalesce((select jsonb_agg(jsonb_build_object('at', e.at, 'kind', e.kind, 'to_status', e.to_status, 'note', e.note) order by e.at)
                from public.order_events e where e.order_id = o.id and (p_staff or e.visible_to_customer)), '[]'),
    'pay_to', case when o.payment_method = 'upi_manual' and o.status = 'pending_payment' and o.payment_status = 'unpaid'
                   then (select jsonb_build_object('upi_id', s.upi_id, 'payee_name', coalesce(s.upi_payee_name, '')) from public.checkout_settings s where s.id = 1) end,
    'shipment', (select jsonb_build_object('courier', sh.courier_name, 'tracking_number', sh.tracking_number, 'tracking_url', sh.tracking_url,
                  'expected_delivery', sh.expected_delivery, 'shipped_at', sh.shipped_at, 'delivered_at', sh.delivered_at,
                  'courier_id', case when p_staff then sh.courier_id end)
                 from public.shipments sh where sh.order_id = o.id)
  ) || case when p_staff then jsonb_build_object('id', o.id, 'user_id', o.user_id, 'cancel_reason', o.cancel_reason, 'payment_proof_path', o.payment_proof_path,
         'notifications', coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'kind', n.kind, 'status', n.status, 'sent_via', n.sent_via, 'sent_at', n.sent_at, 'created_at', n.created_at) order by n.created_at)
           from public.notifications n where n.order_id = o.id), '[]')) else '{}'::jsonb end
  from public.orders o where o.id = p_id
$$;

