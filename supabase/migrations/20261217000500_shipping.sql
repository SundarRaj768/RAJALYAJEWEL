-- Phase 4.6: shipping, courier tracking and customer messages.
-- Tracking shows only what the store enters (courier, tracking number, the store's own updates):
-- no live courier feed is invented. Messages are queued for the store to send; nothing is sent
-- automatically until an email or WhatsApp service is chosen and approved.

-- ---------------------------------------------------------------- couriers (the owner adds tracking links)
create table public.couriers (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(btrim(name)) between 2 and 60 and name !~ '[<>]'),
  -- e.g. https://courier.example/track?awb={awb}; left empty until the owner adds the courier's real page
  tracking_url_template text check (tracking_url_template is null or (tracking_url_template ~ '^https://[^\s<>"]+$' and position('{awb}' in tracking_url_template) > 0)),
  needs_tracking_number boolean not null default true,
  is_active boolean not null default true,
  display_order int not null default 0,
  created_at timestamptz not null default now()
);
insert into public.couriers (name, display_order, needs_tracking_number) values
  ('India Post', 1, true), ('Blue Dart', 2, true), ('DTDC', 3, true), ('Delhivery', 4, true), ('Ekart', 5, true),
  ('Xpressbees', 6, true), ('Shadowfax', 7, true), ('Professional Couriers', 8, true), ('Hand delivery by the store', 9, false);
alter table public.couriers enable row level security;
revoke all on public.couriers from anon;
create policy staff_read on public.couriers for select to authenticated using (public.is_staff());
create policy owner_write on public.couriers for all to authenticated using (public.has_role('owner')) with check (public.has_role('owner'));
create trigger couriers_audit after insert or update or delete on public.couriers for each row execute function public.audit_row();

-- website address used in links inside customer messages
alter table public.checkout_settings add column site_url text check (site_url is null or site_url ~ '^https://[A-Za-z0-9.-]+(/[^\s<>"]*)?$');

-- ---------------------------------------------------------------- shipments
create table public.shipments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders (id) on delete cascade,
  courier_id uuid references public.couriers (id) on delete set null,
  courier_name text not null,
  tracking_number text not null default '' check (tracking_number = '' or tracking_number ~ '^[A-Za-z0-9-]{4,40}$'),
  tracking_url text check (tracking_url is null or tracking_url ~ '^https://[^\s<>"]+$'),
  expected_delivery date,
  shipped_at timestamptz not null default now(),
  delivered_at timestamptz,
  updated_at timestamptz not null default now()
);
create trigger shipments_touch before update on public.shipments for each row execute function public.touch_row();
alter table public.shipments enable row level security;
revoke all on public.shipments from anon;
revoke insert, update, delete on public.shipments from authenticated;
create policy own_or_staff_read on public.shipments for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id and (o.user_id = auth.uid() or public.has_role('owner', 'inventory_manager', 'viewer'))));

alter table public.order_events drop constraint order_events_kind_check;
alter table public.order_events add constraint order_events_kind_check check (kind in ('placed', 'status', 'note', 'expired', 'payment', 'shipping'));

-- ---------------------------------------------------------------- shipping an order
-- Called when a packed order leaves (status → shipped), or later to correct the courier details.
create or replace function public.save_shipment(p_order uuid, p_courier uuid, p_tracking text, p_expected date default null, p_note text default '')
returns void language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  c public.couriers;
  trk text := upper(btrim(coalesce(p_tracking, '')));
  url text;
  first_time boolean;
begin
  if not public.has_role('owner', 'inventory_manager') then
    raise exception 'Not allowed to ship orders' using errcode = '42501';
  end if;
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'Order not found' using errcode = 'P0002'; end if;
  if o.status not in ('packed', 'shipped') then
    raise exception 'Only packed or shipped orders can have courier details' using errcode = '22023';
  end if;
  select * into c from public.couriers where id = p_courier and is_active;
  if not found then raise exception 'Choose a courier' using errcode = '22023'; end if;
  if c.needs_tracking_number and trk !~ '^[A-Z0-9-]{4,40}$' then
    raise exception 'Enter the tracking number (AWB) from the courier receipt' using errcode = '22023';
  end if;
  if trk <> '' and trk !~ '^[A-Z0-9-]{4,40}$' then
    raise exception 'The tracking number can only contain letters, numbers and -' using errcode = '22023';
  end if;
  if p_expected is not null and (p_expected < (now() at time zone 'Asia/Kolkata')::date or p_expected > (now() at time zone 'Asia/Kolkata')::date + 60) then
    raise exception 'The expected delivery date must be within the next 60 days' using errcode = '22023';
  end if;
  url := case when c.tracking_url_template is not null and trk <> '' then replace(c.tracking_url_template, '{awb}', trk) end;
  first_time := o.status = 'packed';
  insert into public.shipments (order_id, courier_id, courier_name, tracking_number, tracking_url, expected_delivery)
  values (o.id, c.id, c.name, trk, url, p_expected)
  on conflict (order_id) do update set courier_id = excluded.courier_id, courier_name = excluded.courier_name,
    tracking_number = excluded.tracking_number, tracking_url = excluded.tracking_url, expected_delivery = excluded.expected_delivery;
  if first_time then
    perform public.set_order_status(o.id, 'shipped', p_note);
  else
    insert into public.order_events (order_id, kind, note) values (o.id, 'shipping',
      'Courier details updated: ' || c.name || case when trk <> '' then ' · ' || trk else '' end);
  end if;
end $$;

-- the store's own tracking updates (from the courier's page or a phone call); never generated
create or replace function public.add_tracking_update(p_order uuid, p_kind text, p_note text default '')
returns void language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  label text;
begin
  if not public.has_role('owner', 'inventory_manager') then
    raise exception 'Not allowed to update orders' using errcode = '42501';
  end if;
  if coalesce(p_note, '') ~ '[<>]' or length(coalesce(p_note, '')) > 300 then
    raise exception 'Notes cannot contain < or > and must be under 300 characters' using errcode = '22023';
  end if;
  label := case p_kind when 'in_transit' then 'In transit' when 'out_for_delivery' then 'Out for delivery'
    when 'delivery_attempted' then 'Delivery attempted' when 'note' then 'Update from the store' end;
  if label is null then raise exception 'Unknown update' using errcode = '22023'; end if;
  if p_kind = 'note' and length(btrim(coalesce(p_note, ''))) < 3 then raise exception 'Write the update' using errcode = '22023'; end if;
  select * into o from public.orders where id = p_order;
  if not found then raise exception 'Order not found' using errcode = 'P0002'; end if;
  if o.status <> 'shipped' then raise exception 'Updates can be added while the order is on its way' using errcode = '22023'; end if;
  insert into public.order_events (order_id, kind, note) values (o.id, 'shipping', label || case when btrim(coalesce(p_note, '')) <> '' then ': ' || btrim(p_note) else '' end);
end $$;

-- set_order_status: "shipped" now needs courier details (save_shipment), and delivery is recorded on the shipment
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
  if p_to = 'shipped' and not exists (select 1 from public.shipments where order_id = o.id) then
    raise exception 'Add the courier and tracking number to ship the order' using errcode = '22023';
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
  elsif p_to = 'delivered' then
    update public.shipments set delivered_at = now() where order_id = o.id;
  end if;

  update public.orders set status = p_to,
    reservation_expires_at = case when p_to = 'pending_payment' then reservation_expires_at else null end,
    cancel_reason = case when p_to = 'cancelled' then btrim(p_note) else cancel_reason end
  where id = o.id;
  insert into public.order_events (order_id, kind, to_status, note) values (o.id, 'status', p_to, btrim(coalesce(p_note, '')));
  perform public.write_audit('order.' || p_to, 'orders', o.id::text, jsonb_build_object('status', o.status), jsonb_build_object('status', p_to, 'note', p_note));
end $$;

-- ---------------------------------------------------------------- customer messages (queued for the store to send)
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  kind text not null check (kind in ('order_placed', 'payment_received', 'payment_rejected', 'order_shipped', 'tracking_update', 'order_delivered', 'order_cancelled')),
  to_email text not null,
  to_phone text not null,
  -- skipped: the customer turned off order emails in their account
  status text not null default 'queued' check (status in ('queued', 'sent', 'skipped')),
  sent_via text check (sent_via is null or sent_via in ('email', 'whatsapp', 'other')),
  sent_at timestamptz,
  sent_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index notifications_queue_idx on public.notifications (status, created_at desc);
create index notifications_order_idx on public.notifications (order_id, created_at);
alter table public.notifications enable row level security;
revoke all on public.notifications from anon;
revoke insert, update, delete on public.notifications from authenticated;
create policy staff_read on public.notifications for select to authenticated using (public.has_role('owner', 'inventory_manager'));

create or replace function public.queue_notification() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  k text;
  wants boolean := true;
begin
  if not new.visible_to_customer then return new; end if;
  k := case
    when new.kind = 'placed' then 'order_placed'
    when new.kind = 'expired' then 'order_cancelled'
    when new.kind = 'status' and new.to_status = 'shipped' then 'order_shipped'
    when new.kind = 'status' and new.to_status = 'delivered' then 'order_delivered'
    when new.kind = 'status' and new.to_status = 'cancelled' then 'order_cancelled'
    when new.kind = 'payment' and (new.note = 'Payment received' or new.note = 'Cash payment received') then 'payment_received'
    when new.kind = 'payment' and new.note like 'Payment not found:%' then 'payment_rejected'
    when new.kind = 'shipping' and new.note not like 'Courier details updated:%' then 'tracking_update'
  end;
  if k is null then return new; end if;
  select * into o from public.orders where id = new.order_id;
  if o.user_id is not null then
    select order_updates_email into wants from public.customer_profiles where user_id = o.user_id;
  end if;
  insert into public.notifications (order_id, kind, to_email, to_phone, status)
  values (o.id, k, o.contact_email, o.contact_phone, case when coalesce(wants, true) then 'queued' else 'skipped' end);
  return new;
end $$;
create trigger order_events_notify after insert on public.order_events for each row execute function public.queue_notification();
revoke execute on function public.queue_notification() from public, anon, authenticated;

create or replace function public.mark_notification_sent(p_id uuid, p_via text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_role('owner', 'inventory_manager') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if p_via not in ('email', 'whatsapp', 'other') then raise exception 'Unknown channel' using errcode = '22023'; end if;
  update public.notifications set status = 'sent', sent_via = p_via, sent_at = now(), sent_by = auth.uid()
  where id = p_id and status = 'queued';
  if not found then raise exception 'This message is not waiting to be sent' using errcode = '22023'; end if;
end $$;

-- ---------------------------------------------------------------- order views include the shipment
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

revoke all on function public.save_shipment(uuid, uuid, text, date, text), public.add_tracking_update(uuid, text, text), public.mark_notification_sent(uuid, text) from public, anon;
grant execute on function public.save_shipment(uuid, uuid, text, date, text), public.add_tracking_update(uuid, text, text), public.mark_notification_sent(uuid, text) to authenticated;
