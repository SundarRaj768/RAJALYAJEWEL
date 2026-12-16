-- Phase 4.4: cash on delivery and manual UPI.
-- A screenshot or a transaction reference from the shopper is never proof of payment:
-- an order becomes "paid" only when the owner confirms the money arrived in the business account.

create type public.payment_method as enum ('cod', 'upi_manual', 'razorpay');

-- ---------------------------------------------------------------- owner settings
alter table public.checkout_settings
  add column cod_enabled boolean not null default false,
  add column cod_max_order_minor bigint check (cod_max_order_minor is null or cod_max_order_minor between 1 and 1000000000),
  add column upi_enabled boolean not null default false,
  add column upi_id text check (upi_id is null or upi_id ~ '^[a-zA-Z0-9._-]{2,255}@[a-zA-Z0-9]{2,64}$'),
  add column upi_payee_name text check (upi_payee_name is null or (length(btrim(upi_payee_name)) between 1 and 60 and upi_payee_name !~ '[<>&]')),
  add constraint upi_needs_id check (not upi_enabled or upi_id is not null),
  -- ordering cannot open without at least one way to pay
  add constraint ordering_needs_payment check (not checkout_enabled or cod_enabled or upi_enabled);

create or replace view public.public_checkout_settings as
select checkout_enabled, shipping_fee_minor, free_shipping_above_minor, ship_states, gst_registered, prices_include_tax, min_order_minor,
  cod_enabled, cod_max_order_minor, upi_enabled
from public.checkout_settings where id = 1;

-- ---------------------------------------------------------------- order payment details
alter table public.orders
  add column payment_method public.payment_method,
  add column payment_reference text check (payment_reference is null or payment_reference ~ '^[A-Za-z0-9-]{6,40}$'),
  add column payment_proof_path text check (payment_proof_path is null or payment_proof_path ~ '^[0-9a-f]{48}/[A-Za-z0-9._-]{1,80}$'),
  add column payment_submitted_at timestamptz,
  add column paid_at timestamptz,
  add column paid_by uuid references auth.users (id) on delete set null,
  add column payment_note text not null default '' check (length(payment_note) <= 300 and payment_note !~ '[<>]');

alter table public.order_events drop constraint order_events_kind_check;
alter table public.order_events add constraint order_events_kind_check check (kind in ('placed', 'status', 'note', 'expired', 'payment'));

-- ---------------------------------------------------------------- private bucket for payment screenshots
-- Shoppers may add a screenshot to their own unpaid UPI order (by its secret link). Nobody but the owner
-- and inventory managers can read them, and only through short-lived links.
create or replace function public.can_upload_payment_proof(p_token text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(p_token, '') ~ '^[0-9a-f]{48}$' and exists (
    select 1 from public.orders where public_token = p_token and payment_method = 'upi_manual' and status = 'pending_payment' and payment_status = 'unpaid')
$$;

do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('payment-proofs', 'payment-proofs', false, 5242880, array['image/webp', 'image/jpeg', 'image/png'])
    on conflict (id) do update set public = false, file_size_limit = 5242880, allowed_mime_types = array['image/webp', 'image/jpeg', 'image/png'];
    execute $p$create policy payment_proof_upload on storage.objects for insert to anon, authenticated
      with check (bucket_id = 'payment-proofs' and public.can_upload_payment_proof((storage.foldername(name))[1]))$p$;
    execute $p$create policy payment_proof_staff_read on storage.objects for select to authenticated
      using (bucket_id = 'payment-proofs' and public.has_role('owner', 'inventory_manager'))$p$;
    execute $p$create policy payment_proof_owner_delete on storage.objects for delete to authenticated
      using (bucket_id = 'payment-proofs' and public.has_role('owner'))$p$;
  end if;
end $$;

-- ---------------------------------------------------------------- placing an order (now with a way to pay)
drop function public.place_order(jsonb, jsonb, jsonb, bigint, text);
create function public.place_order(p_items jsonb, p_contact jsonb, p_address jsonb, p_expected_total bigint, p_key text, p_payment_method text)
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
                         p_address ->> 'state');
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
    subtotal_minor, shipping_minor, tax_minor, tax_included, total_minor, status, payment_method, reservation_expires_at)
  values (v_number, token, p_key, auth.uid(), btrim(p_contact ->> 'full_name'), v_email, btrim(p_contact ->> 'phone'), addr,
    (q ->> 'subtotal_minor')::bigint, (q ->> 'shipping_minor')::bigint, (q ->> 'tax_minor')::bigint, (q ->> 'tax_included')::boolean, (q ->> 'total_minor')::bigint,
    case when cod then 'confirmed' else 'pending_payment' end::public.order_status, p_payment_method::public.payment_method,
    case when cod then null else now() + make_interval(mins => s.reservation_minutes) end)
  returning id into v_oid;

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
        'quote', public.quote_cart(p_items, p_address ->> 'state'));
    end if;
    raise;
end $$;

-- ---------------------------------------------------------------- shopper: "I have paid" (UPI)
create or replace function public.submit_payment_proof(p_token text, p_reference text, p_proof_path text default null) returns void
language plpgsql security definer set search_path = public as $$
declare o public.orders;
begin
  if coalesce(p_token, '') !~ '^[0-9a-f]{48}$' then raise exception 'Order not found' using errcode = 'P0002'; end if;
  select * into o from public.orders where public_token = p_token for update;
  if not found then raise exception 'Order not found' using errcode = 'P0002'; end if;
  if o.payment_method is distinct from 'upi_manual' or o.status <> 'pending_payment' or o.payment_status <> 'unpaid' then
    raise exception 'This order is not waiting for a UPI payment' using errcode = '22023';
  end if;
  if coalesce(p_reference, '') !~ '^[A-Za-z0-9-]{6,40}$' then
    raise exception 'Enter the UPI transaction reference (UTR) shown in your UPI app' using errcode = '22023';
  end if;
  if p_proof_path is not null then
    if p_proof_path !~ ('^' || p_token || '/[A-Za-z0-9._-]{1,80}$') then
      raise exception 'Upload the screenshot again' using errcode = '22023';
    end if;
    if to_regclass('storage.objects') is not null
       and not exists (select 1 from storage.objects where bucket_id = 'payment-proofs' and name = p_proof_path) then
      raise exception 'Upload the screenshot again' using errcode = '22023';
    end if;
  end if;
  update public.orders set payment_status = 'pending_verification', payment_reference = p_reference, payment_proof_path = p_proof_path,
    payment_submitted_at = now()
  where id = o.id;
  insert into public.order_events (order_id, kind, note, actor)
  values (o.id, 'payment', 'Payment details sent by the customer (reference ' || p_reference || '). The store is checking its account.', null);
end $$;

-- ---------------------------------------------------------------- owner: money has arrived
create or replace function public.confirm_payment(p_order uuid, p_reference text, p_checked_account boolean, p_note text default '') returns void
language plpgsql security definer set search_path = public as $$
declare o public.orders;
begin
  if not public.has_role('owner') then
    raise exception 'Only the owner can mark an order as paid' using errcode = '42501';
  end if;
  if p_checked_account is not true then
    raise exception 'Check that the money is in your bank or UPI account before marking the order paid' using errcode = '22023';
  end if;
  if coalesce(p_note, '') ~ '[<>]' or length(coalesce(p_note, '')) > 300 then
    raise exception 'Notes cannot contain < or > and must be under 300 characters' using errcode = '22023';
  end if;
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'Order not found' using errcode = 'P0002'; end if;
  if o.payment_status not in ('unpaid', 'pending_verification') then
    raise exception 'This order is already %', o.payment_status using errcode = '22023';
  end if;
  if o.status = 'cancelled' then
    raise exception 'This order is cancelled' using errcode = '22023';
  end if;
  if o.payment_method = 'cod' and o.status not in ('shipped', 'delivered') then
    raise exception 'Cash on delivery is collected when the order is delivered' using errcode = '22023';
  end if;
  if o.payment_method = 'razorpay' then
    raise exception 'Online payments are confirmed by the payment provider, not by hand' using errcode = '22023';
  end if;
  if coalesce(p_reference, '') !~ '^[A-Za-z0-9-]{6,40}$' and o.payment_method <> 'cod' then
    raise exception 'Enter the transaction reference from your bank or UPI app' using errcode = '22023';
  end if;
  update public.orders set payment_status = 'paid', paid_at = now(), paid_by = auth.uid(),
    payment_reference = coalesce(nullif(p_reference, ''), payment_reference), payment_note = btrim(coalesce(p_note, '')),
    status = case when status = 'pending_payment' then 'confirmed'::public.order_status else status end,
    reservation_expires_at = null
  where id = o.id;
  insert into public.order_events (order_id, kind, to_status, note)
  values (o.id, 'payment', case when o.status = 'pending_payment' then 'confirmed'::public.order_status end,
          case when o.payment_method = 'cod' then 'Cash payment received' else 'Payment received' end);
  perform public.write_audit('order.paid', 'orders', o.id::text, jsonb_build_object('payment_status', o.payment_status),
    jsonb_build_object('payment_status', 'paid', 'reference', p_reference, 'note', p_note));
end $$;

-- owner: the payment details did not match anything in the account
create or replace function public.reject_payment(p_order uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  mins int;
begin
  if not public.has_role('owner') then
    raise exception 'Only the owner can review payments' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_reason, ''))) < 3 or p_reason ~ '[<>]' or length(p_reason) > 300 then
    raise exception 'Write a short reason the customer will see' using errcode = '22023';
  end if;
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'Order not found' using errcode = 'P0002'; end if;
  if o.payment_status <> 'pending_verification' then
    raise exception 'There is no payment waiting to be checked' using errcode = '22023';
  end if;
  select reservation_minutes into mins from public.checkout_settings where id = 1;
  -- the shopper gets a fresh hold to pay or send the right details
  update public.orders set payment_status = 'unpaid', payment_note = btrim(p_reason), reservation_expires_at = now() + make_interval(mins => mins)
  where id = o.id;
  insert into public.order_events (order_id, kind, note) values (o.id, 'payment', 'Payment not found: ' || btrim(p_reason));
  perform public.write_audit('order.payment_rejected', 'orders', o.id::text, null, jsonb_build_object('reason', p_reason));
end $$;

-- ---------------------------------------------------------------- reading orders (adds payment details)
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
    'subtotal_minor', o.subtotal_minor, 'shipping_minor', o.shipping_minor, 'tax_minor', o.tax_minor, 'tax_included', o.tax_included, 'total_minor', o.total_minor,
    'events', coalesce((select jsonb_agg(jsonb_build_object('at', e.at, 'kind', e.kind, 'to_status', e.to_status, 'note', e.note) order by e.at)
                from public.order_events e where e.order_id = o.id and (p_staff or e.visible_to_customer)), '[]'),
    -- where to send a UPI payment, only while it is due
    'pay_to', case when o.payment_method = 'upi_manual' and o.status = 'pending_payment' and o.payment_status = 'unpaid'
                   then (select jsonb_build_object('upi_id', s.upi_id, 'payee_name', coalesce(s.upi_payee_name, '')) from public.checkout_settings s where s.id = 1) end
  ) || case when p_staff then jsonb_build_object('id', o.id, 'user_id', o.user_id, 'cancel_reason', o.cancel_reason, 'payment_proof_path', o.payment_proof_path) else '{}'::jsonb end
  from public.orders o where o.id = p_id
$$;

revoke all on function public.place_order(jsonb, jsonb, jsonb, bigint, text, text), public.submit_payment_proof(text, text, text),
  public.can_upload_payment_proof(text), public.confirm_payment(uuid, text, boolean, text), public.reject_payment(uuid, text) from public;
revoke execute on function public.confirm_payment(uuid, text, boolean, text), public.reject_payment(uuid, text) from anon;
grant execute on function public.place_order(jsonb, jsonb, jsonb, bigint, text, text), public.submit_payment_proof(text, text, text),
  public.can_upload_payment_proof(text) to anon, authenticated;
grant execute on function public.confirm_payment(uuid, text, boolean, text), public.reject_payment(uuid, text) to authenticated;
