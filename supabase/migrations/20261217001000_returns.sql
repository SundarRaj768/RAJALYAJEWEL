-- Phase 4.7d: returns. Off until the owner turns them on and sets the number of days (no default period).
-- Customer asks from the delivered order's page -> staff approve or decline -> piece received back (stock returns)
-- -> the owner records a refund made outside the website (never automatic, only for paid orders).

create table public.return_settings (
  id smallint primary key default 1 check (id = 1),
  returns_enabled boolean not null default false,
  window_days int check (window_days is null or window_days between 1 and 60),
  policy_text text not null default '' check (length(policy_text) <= 1000 and policy_text !~ '[<>]'),
  updated_at timestamptz not null default now(),
  check (not returns_enabled or window_days is not null)
);
insert into public.return_settings (id) values (1);
create trigger return_settings_touch before update on public.return_settings for each row execute function public.touch_row();
create trigger return_settings_audit after update on public.return_settings for each row execute function public.audit_row();
alter table public.return_settings enable row level security;
revoke all on public.return_settings from anon;
revoke insert, delete on public.return_settings from authenticated;
create policy staff_read on public.return_settings for select to authenticated using (public.is_staff());
create policy owner_update on public.return_settings for update to authenticated using (public.has_role('owner')) with check (public.has_role('owner'));

create table public.return_requests (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders (id) on delete cascade,
  status text not null default 'requested' check (status in ('requested', 'approved', 'rejected', 'received', 'refunded', 'closed')),
  items jsonb not null,
  reason text not null check (reason in ('damaged', 'wrong_item', 'not_as_described', 'size_fit', 'changed_mind', 'other')),
  details text not null default '' check (length(details) <= 500 and details !~ '[<>]'),
  staff_note text not null default '' check (length(staff_note) <= 300),
  refund_minor bigint check (refund_minor is null or refund_minor > 0),
  refund_reference text check (refund_reference is null or refund_reference ~ '^[A-Za-z0-9-]{4,40}$'),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  received_at timestamptz,
  refunded_at timestamptz,
  updated_at timestamptz not null default now()
);
create trigger return_requests_touch before update on public.return_requests for each row execute function public.touch_row();
create trigger return_requests_audit after insert or update on public.return_requests for each row execute function public.audit_row();
alter table public.return_requests enable row level security;
revoke all on public.return_requests from anon;
revoke insert, update, delete on public.return_requests from authenticated;
create policy staff_read on public.return_requests for select to authenticated using (public.is_staff());

-- returned pieces go back into stock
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
    when 'returned' then d_on := p_quantity;
    else raise exception 'Unsupported order stock movement %', p_type;
  end case;
  if inv.on_hand + d_on < 0 or inv.reserved + d_res < 0 or inv.reserved + d_res > inv.on_hand + d_on then
    raise exception 'Not enough stock' using errcode = '23514';
  end if;
  update public.inventory set on_hand = on_hand + d_on, reserved = reserved + d_res, updated_at = now() where id = inv.id returning * into inv;
  insert into public.inventory_transactions (product_id, txn_type, quantity, on_hand_after, reserved_after, reason)
  values (p_product_id, p_type, case when p_type::text in ('reserved', 'returned') then p_quantity else -p_quantity end, inv.on_hand, inv.reserved, left(p_reason, 300));
end $$;
revoke execute on function public.order_stock(uuid, public.stock_txn_type, int, text) from public, anon, authenticated;

-- what the customer sees on the order page (by its secret link)
create or replace function public.return_info(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  o public.orders;
  s public.return_settings;
  rr public.return_requests;
  delivered timestamptz;
  deadline timestamptz;
  avail text;
begin
  if coalesce(p_token, '') !~ '^[0-9a-f]{48}$' then return null; end if;
  select * into o from public.orders where public_token = p_token;
  if not found then return null; end if;
  select * into s from public.return_settings where id = 1;
  select * into rr from public.return_requests where order_id = o.id;
  select sh.delivered_at into delivered from public.shipments sh where sh.order_id = o.id;
  if s.returns_enabled and delivered is not null then deadline := delivered + make_interval(days => s.window_days); end if;
  avail := case
    when rr.id is not null then 'requested'
    when not s.returns_enabled then 'off'
    when o.status <> 'delivered' then 'not_delivered'
    when deadline is null or now() > deadline then 'window_closed'
    else 'available' end;
  return jsonb_build_object(
    'availability', avail, 'window_days', case when s.returns_enabled then s.window_days end,
    'policy_text', case when s.returns_enabled then s.policy_text else '' end, 'deadline', deadline,
    'items', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'sku', i.sku, 'quantity', i.quantity) order by i.name), '[]')
              from public.order_items i where i.order_id = o.id),
    'request', case when rr.id is null then null else jsonb_build_object('status', rr.status, 'items', rr.items, 'reason', rr.reason, 'details', rr.details,
      'staff_note', rr.staff_note, 'refund_minor', rr.refund_minor, 'created_at', rr.created_at, 'refunded_at', rr.refunded_at) end);
end $$;
revoke execute on function public.return_info(text) from public;
grant execute on function public.return_info(text) to anon, authenticated;

create or replace function public.request_return(p_token text, p_items jsonb, p_reason text, p_details text default '') returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  info jsonb := public.return_info(p_token);
  o public.orders;
  it jsonb;
  clean jsonb := '[]';
  qty int;
  oi public.order_items;
begin
  if info is null then raise exception 'Order not found' using errcode = 'P0002'; end if;
  if info ->> 'availability' <> 'available' then
    raise exception '%', case info ->> 'availability'
      when 'requested' then 'A return has already been requested for this order'
      when 'off' then 'Returns are not offered at the moment. Please contact the shop.'
      when 'not_delivered' then 'Returns can be requested once the order is delivered'
      else 'The return period for this order has ended. Please contact the shop.' end using errcode = '22023';
  end if;
  select * into o from public.orders where public_token = p_token for update;
  if p_reason is null or p_reason not in ('damaged', 'wrong_item', 'not_as_described', 'size_fit', 'changed_mind', 'other') then
    raise exception 'Choose a reason' using errcode = '22023';
  end if;
  if length(coalesce(p_details, '')) > 500 or coalesce(p_details, '') ~ '[<>]' then raise exception 'Keep the details under 500 characters, without < or >' using errcode = '22023'; end if;
  if p_reason = 'other' and length(btrim(coalesce(p_details, ''))) < 5 then raise exception 'Tell us a little about the reason' using errcode = '22023'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 30 then raise exception 'Choose the pieces to return' using errcode = '22023'; end if;
  for it in select * from jsonb_array_elements(p_items) loop
    if coalesce(it ->> 'item_id', '') !~* '^[0-9a-f-]{36}$' or jsonb_typeof(it -> 'quantity') <> 'number' then raise exception 'Choose the pieces to return' using errcode = '22023'; end if;
    select * into oi from public.order_items where id = (it ->> 'item_id')::uuid and order_id = o.id;
    qty := (it ->> 'quantity')::int;
    if oi.id is null or qty < 1 or qty > oi.quantity or clean @> jsonb_build_array(jsonb_build_object('item_id', oi.id)) then
      raise exception 'Choose the pieces to return' using errcode = '22023';
    end if;
    clean := clean || jsonb_build_object('item_id', oi.id, 'name', oi.name, 'quantity', qty);
  end loop;
  insert into public.return_requests (order_id, items, reason, details) values (o.id, clean, p_reason, btrim(coalesce(p_details, '')));
  insert into public.order_events (order_id, kind, note) values (o.id, 'note', 'Return requested');
  return jsonb_build_object('status', 'requested');
end $$;
revoke execute on function public.request_return(text, jsonb, text, text) from public;
grant execute on function public.request_return(text, jsonb, text, text) to anon, authenticated;

-- the most that can be refunded: what was paid for the pieces coming back (delivery is not included)
create or replace function public.return_refundable(p_return uuid) returns bigint
language sql stable security definer set search_path = public as $$
  select coalesce(sum(floor((oi.line_total_minor - oi.discount_minor)::numeric * (x ->> 'quantity')::int / oi.quantity)), 0)::bigint
  from public.return_requests r cross join jsonb_array_elements(r.items) x join public.order_items oi on oi.id = (x ->> 'item_id')::uuid
  where r.id = p_return
$$;
revoke execute on function public.return_refundable(uuid) from public, anon, authenticated;

create or replace function public.decide_return(p_id uuid, p_approve boolean, p_note text default '') returns void
language plpgsql security definer set search_path = public as $$
declare rr public.return_requests;
begin
  if not public.has_role('owner', 'inventory_manager') then raise exception 'Not allowed' using errcode = '42501'; end if;
  select * into rr from public.return_requests where id = p_id for update;
  if not found then raise exception 'Return not found' using errcode = 'P0002'; end if;
  if rr.status <> 'requested' then raise exception 'This return has already been decided' using errcode = '22023'; end if;
  if not p_approve and length(btrim(coalesce(p_note, ''))) < 3 then raise exception 'Tell the customer why' using errcode = '22023'; end if;
  update public.return_requests set status = case when p_approve then 'approved' else 'rejected' end, staff_note = left(btrim(coalesce(p_note, '')), 300), decided_at = now() where id = p_id;
  insert into public.order_events (order_id, kind, note) values (rr.order_id, 'note',
    case when p_approve then 'Return approved' else 'Return declined' end || case when btrim(coalesce(p_note, '')) <> '' then ': ' || left(btrim(p_note), 300) else '' end);
end $$;

create or replace function public.receive_return(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  rr public.return_requests;
  x jsonb;
  oi public.order_items;
  n text;
begin
  if not public.has_role('owner', 'inventory_manager') then raise exception 'Not allowed' using errcode = '42501'; end if;
  select * into rr from public.return_requests where id = p_id for update;
  if not found then raise exception 'Return not found' using errcode = 'P0002'; end if;
  if rr.status <> 'approved' then raise exception 'Only approved returns can be received' using errcode = '22023'; end if;
  select order_number into n from public.orders where id = rr.order_id;
  for x in select * from jsonb_array_elements(rr.items) loop
    select * into oi from public.order_items where id = (x ->> 'item_id')::uuid;
    if oi.product_id is not null then perform public.order_stock(oi.product_id, 'returned', (x ->> 'quantity')::int, 'Return ' || n); end if;
  end loop;
  update public.return_requests set status = 'received', received_at = now() where id = p_id;
  insert into public.order_events (order_id, kind, note) values (rr.order_id, 'note', 'Returned pieces received by the shop');
end $$;

-- refund paid outside the website (UPI/bank/cash), recorded by the owner after checking it went through
create or replace function public.record_refund(p_id uuid, p_amount bigint, p_reference text, p_checked boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  rr public.return_requests;
  o public.orders;
  cap bigint;
  all_back boolean;
begin
  if not public.has_role('owner') then raise exception 'Only the owner can record refunds' using errcode = '42501'; end if;
  select * into rr from public.return_requests where id = p_id for update;
  if not found then raise exception 'Return not found' using errcode = 'P0002'; end if;
  if rr.status <> 'received' then raise exception 'Record a refund once the pieces are received back' using errcode = '22023'; end if;
  select * into o from public.orders where id = rr.order_id for update;
  if o.payment_status <> 'paid' then raise exception 'This order is not marked paid, so there is nothing to refund' using errcode = '22023'; end if;
  if p_checked is not true then raise exception 'Confirm the refund has been sent' using errcode = '22023'; end if;
  if coalesce(p_reference, '') !~ '^[A-Za-z0-9-]{4,40}$' then raise exception 'Enter the refund reference from your bank or UPI app' using errcode = '22023'; end if;
  cap := public.return_refundable(p_id);
  if p_amount is null or p_amount < 1 or p_amount > cap then
    raise exception 'The refund can be up to % paise for these pieces', cap using errcode = '22023';
  end if;
  update public.return_requests set status = 'refunded', refund_minor = p_amount, refund_reference = p_reference, refunded_at = now() where id = p_id;
  select bool_and(coalesce((select sum((x ->> 'quantity')::int) from jsonb_array_elements(rr.items) x where (x ->> 'item_id')::uuid = oi.id), 0) >= oi.quantity)
    into all_back from public.order_items oi where oi.order_id = o.id;
  if all_back then update public.orders set payment_status = 'refunded' where id = o.id; end if;
  insert into public.order_events (order_id, kind, note) values (o.id, 'note', 'Refund sent: ₹' || to_char(p_amount / 100.0, 'FM99999999990.00'));
  perform public.write_audit('return.refunded', 'return_requests', p_id::text, null, jsonb_build_object('amount_minor', p_amount, 'reference', p_reference));
end $$;

-- received but no refund (e.g. exchanged, or the order was never paid)
create or replace function public.close_return(p_id uuid, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare rr public.return_requests;
begin
  if not public.has_role('owner') then raise exception 'Only the owner can close returns' using errcode = '42501'; end if;
  select * into rr from public.return_requests where id = p_id for update;
  if not found then raise exception 'Return not found' using errcode = 'P0002'; end if;
  if rr.status <> 'received' then raise exception 'Only received returns can be closed' using errcode = '22023'; end if;
  if length(btrim(coalesce(p_note, ''))) < 3 then raise exception 'Add a short note' using errcode = '22023'; end if;
  update public.return_requests set status = 'closed', staff_note = left(btrim(p_note), 300) where id = p_id;
  insert into public.order_events (order_id, kind, note) values (rr.order_id, 'note', 'Return closed: ' || left(btrim(p_note), 300));
end $$;

create or replace function public.admin_returns(p_status text) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not public.is_staff() then null else coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id, 'order_number', o.order_number, 'order_id', o.id, 'customer', o.contact_name, 'status', r.status, 'items', r.items,
    'reason', r.reason, 'details', r.details, 'staff_note', r.staff_note, 'refund_minor', r.refund_minor, 'refund_reference', r.refund_reference,
    'refundable_minor', public.return_refundable(r.id), 'payment_status', o.payment_status, 'created_at', r.created_at
  ) order by r.created_at desc), '[]') end
  from public.return_requests r join public.orders o on o.id = r.order_id
  where p_status = 'all' or r.status = p_status
$$;

revoke execute on function public.decide_return(uuid, boolean, text), public.receive_return(uuid), public.record_refund(uuid, bigint, text, boolean),
  public.close_return(uuid, text), public.admin_returns(text) from public, anon;
grant execute on function public.decide_return(uuid, boolean, text), public.receive_return(uuid), public.record_refund(uuid, bigint, text, boolean),
  public.close_return(uuid, text), public.admin_returns(text) to authenticated;
