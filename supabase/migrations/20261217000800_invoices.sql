-- Phase 4.7b: invoices. Issued by the owner once an order is paid; numbered per Indian financial year (IST).
-- A "Tax invoice" only when the owner has said the business is GST-registered and entered a GSTIN.
-- The invoice is a frozen copy (later product or setting changes never alter an issued invoice).

-- each line's share of a coupon, worked out at the end of the order's transaction (after its items exist)
alter table public.order_items add column discount_minor bigint not null default 0 check (discount_minor >= 0);

create or replace function public.set_line_discounts() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  slugs text[];
  r record;
  total bigint := 0;
  last_id uuid;
  left_over bigint := new.discount_minor;
  share bigint;
begin
  select category_slugs into slugs from public.coupons where id = new.coupon_id;
  create temp table if not exists _lines (id uuid, t bigint, pid uuid) on commit drop;
  delete from _lines;
  insert into _lines
    select oi.id, oi.line_total_minor, oi.product_id
    from public.order_items oi join public.products p on p.id = oi.product_id join public.product_categories c on c.id = p.category_id
    where oi.order_id = new.order_id and oi.line_total_minor > 0 and (cardinality(coalesce(slugs, '{}')) = 0 or c.slug = any (slugs));
  select coalesce(sum(t), 0) into total from _lines;
  if total = 0 or new.discount_minor = 0 then return null; end if;
  select id into last_id from _lines order by pid desc limit 1;
  for r in select * from _lines order by pid loop
    share := case when r.id = last_id then left_over else floor(new.discount_minor::numeric * r.t / total)::bigint end;
    update public.order_items set discount_minor = share where id = r.id;
    left_over := left_over - share;
  end loop;
  return null;
end $$;
revoke execute on function public.set_line_discounts() from public, anon, authenticated;
create constraint trigger coupon_line_discounts after insert on public.coupon_redemptions
  deferrable initially deferred for each row execute function public.set_line_discounts();

-- ---------------------------------------------------------------- invoice settings (owner)
create table public.invoice_settings (
  id smallint primary key default 1 check (id = 1),
  legal_name text not null default '' check (length(legal_name) <= 120 and legal_name !~ '[<>]'),
  address text not null default '' check (length(address) <= 400 and address !~ '[<>]'),
  seller_state text not null default '' check (length(seller_state) <= 60),
  gstin text check (gstin is null or gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'),
  prefix text not null default 'INV' check (prefix ~ '^[A-Z]{1,6}$'),
  default_hsn text check (default_hsn is null or default_hsn ~ '^[0-9]{4,8}$'),
  note text not null default '' check (length(note) <= 300 and note !~ '[<>]'),
  updated_at timestamptz not null default now()
);
insert into public.invoice_settings (id) values (1);
create trigger invoice_settings_touch before update on public.invoice_settings for each row execute function public.touch_row();
create trigger invoice_settings_audit after update on public.invoice_settings for each row execute function public.audit_row();
alter table public.invoice_settings enable row level security;
revoke all on public.invoice_settings from anon;
revoke insert, delete on public.invoice_settings from authenticated;
create policy staff_read on public.invoice_settings for select to authenticated using (public.is_staff());
create policy owner_update on public.invoice_settings for update to authenticated using (public.has_role('owner')) with check (public.has_role('owner'));

create table public.invoice_counters (fy text primary key, last_number int not null);
alter table public.invoice_counters enable row level security;
revoke all on public.invoice_counters from anon, authenticated;

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders (id) on delete restrict,
  number text not null unique,
  kind text not null check (kind in ('tax_invoice', 'invoice')),
  issued_at timestamptz not null default now(),
  issued_by uuid references auth.users (id),
  data jsonb not null
);
alter table public.invoices enable row level security;
revoke all on public.invoices from anon;
revoke insert, update, delete on public.invoices from authenticated;
create policy staff_read on public.invoices for select to authenticated using (public.is_staff());

-- ---------------------------------------------------------------- issuing
create or replace function public.issue_invoice(p_order_number text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  s public.invoice_settings;
  cs public.checkout_settings;
  inv public.invoices;
  gst boolean;
  intra boolean;
  v_fy text;
  y int;
  m int;
  num int;
  v_number text;
  lines jsonb := '[]';
  r record;
  net bigint;
  tax bigint;
  taxes bigint[] := '{}';
  ids int[] := '{}';
  diff bigint;
  big int := 0;
  k int := 0;
  cg bigint;
  t_taxable bigint := 0; t_cgst bigint := 0; t_sgst bigint := 0; t_igst bigint := 0;
  data jsonb;
begin
  if not public.has_role('owner') then
    raise exception 'Only the owner can issue invoices' using errcode = '42501';
  end if;
  select * into o from public.orders where order_number = p_order_number for update;
  if not found then raise exception 'Order not found' using errcode = 'P0002'; end if;
  select * into inv from public.invoices where order_id = o.id;
  if found then return jsonb_build_object('number', inv.number, 'token', o.public_token); end if;
  if o.payment_status <> 'paid' then
    raise exception 'An invoice can be made once the payment is confirmed' using errcode = '22023';
  end if;
  select * into s from public.invoice_settings where id = 1;
  select * into cs from public.checkout_settings where id = 1;
  if length(btrim(s.legal_name)) < 2 or length(btrim(s.address)) < 10 or s.seller_state = '' then
    raise exception 'Add your business name, address and state in Admin › Checkout › Invoice details first' using errcode = '22023';
  end if;
  gst := cs.gst_registered;
  if gst and s.gstin is null then
    raise exception 'Your shop is set as GST-registered: add the GSTIN in Invoice details first' using errcode = '22023';
  end if;
  intra := lower(o.shipping_address ->> 'state') = lower(s.seller_state);

  -- per line tax, reconciled to the tax the customer paid
  for r in select * from public.order_items where order_id = o.id order by name, id loop
    k := k + 1;
    net := r.line_total_minor - r.discount_minor;
    tax := case when not gst then 0
                when o.tax_included then round(net * r.tax_rate_bp::numeric / (10000 + r.tax_rate_bp))
                else round(net * r.tax_rate_bp::numeric / 10000) end;
    taxes := taxes || tax;
    if big = 0 or tax > taxes[big] then big := k; end if;
  end loop;
  if gst and k > 0 then
    diff := coalesce(o.tax_minor, 0) - (select sum(x) from unnest(taxes) x);
    taxes[big] := taxes[big] + diff;
  end if;
  k := 0;
  for r in select * from public.order_items where order_id = o.id order by name, id loop
    k := k + 1;
    net := r.line_total_minor - r.discount_minor;
    tax := taxes[k];
    cg := case when gst and intra then floor(tax / 2.0)::bigint else 0 end;
    lines := lines || jsonb_build_object('name', r.name, 'sku', r.sku, 'hsn', s.default_hsn, 'quantity', r.quantity, 'unit_price_minor', r.unit_price_minor,
      'gross_minor', r.line_total_minor, 'discount_minor', r.discount_minor,
      'taxable_minor', case when gst and o.tax_included then net - tax else net end,
      'rate_bp', case when gst then r.tax_rate_bp else 0 end,
      'cgst_minor', cg, 'sgst_minor', case when gst and intra then tax - cg else 0 end, 'igst_minor', case when gst and not intra then tax else 0 end,
      'total_minor', case when gst and o.tax_included then net else net + tax end);
    t_taxable := t_taxable + case when gst and o.tax_included then net - tax else net end;
    t_cgst := t_cgst + cg;
    t_sgst := t_sgst + case when gst and intra then tax - cg else 0 end;
    t_igst := t_igst + case when gst and not intra then tax else 0 end;
  end loop;

  y := extract(year from now() at time zone 'Asia/Kolkata')::int;
  m := extract(month from now() at time zone 'Asia/Kolkata')::int;
  if m < 4 then y := y - 1; end if;
  v_fy := y || '-' || lpad(((y + 1) % 100)::text, 2, '0');
  insert into public.invoice_counters (fy, last_number) values (v_fy, 1)
    on conflict (fy) do update set last_number = public.invoice_counters.last_number + 1
    returning last_number into num;
  v_number := s.prefix || '/' || v_fy || '/' || lpad(num::text, 4, '0');

  data := jsonb_build_object(
    'number', v_number, 'kind', case when gst then 'tax_invoice' else 'invoice' end, 'issued_at', now(),
    'order_number', o.order_number, 'placed_at', o.placed_at, 'payment_method', o.payment_method,
    'seller', jsonb_build_object('legal_name', s.legal_name, 'address', s.address, 'state', s.seller_state, 'gstin', case when gst then s.gstin end),
    'buyer', jsonb_build_object('name', o.contact_name, 'phone', o.contact_phone, 'email', o.contact_email, 'address', o.shipping_address - 'country'),
    'place_of_supply', o.shipping_address ->> 'state', 'intra_state', intra, 'tax_included', coalesce(o.tax_included, false),
    'lines', lines, 'subtotal_minor', o.subtotal_minor, 'discount_minor', o.discount_minor, 'coupon_code', o.coupon_code,
    'shipping_minor', coalesce(o.shipping_minor, 0), 'taxable_minor', t_taxable,
    'cgst_minor', t_cgst, 'sgst_minor', t_sgst, 'igst_minor', t_igst, 'tax_minor', t_cgst + t_sgst + t_igst,
    'total_minor', o.total_minor, 'note', s.note);
  insert into public.invoices (order_id, number, kind, issued_by, data)
    values (o.id, v_number, data ->> 'kind', auth.uid(), data);
  insert into public.order_events (order_id, kind, note, visible_to_customer) values (o.id, 'note', 'Invoice ' || v_number || ' issued', true);
  perform public.write_audit('invoice.issued', 'invoices', v_number, null, jsonb_build_object('order_number', o.order_number));
  return jsonb_build_object('number', v_number, 'token', o.public_token);
end $$;
revoke execute on function public.issue_invoice(text) from public, anon;
grant execute on function public.issue_invoice(text) to authenticated;

-- the customer (or anyone holding the order's secret link) can open its invoice
create or replace function public.get_invoice(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select i.data from public.invoices i join public.orders o on o.id = i.order_id
  where p_token ~ '^[0-9a-f]{48}$' and o.public_token = p_token
$$;
revoke execute on function public.get_invoice(text) from public;
grant execute on function public.get_invoice(text) to anon, authenticated;
