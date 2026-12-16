-- Phase 4.2: checkout settings and server-side pricing of a bag.
-- The browser sends product ids and quantities only; prices, stock, delivery and tax are worked out here.
-- Same rules as src/domain/checkout.ts (tested against the same cases).

create table public.checkout_settings (
  id smallint primary key default 1 check (id = 1),
  checkout_enabled boolean not null default false,
  shipping_fee_minor bigint check (shipping_fee_minor is null or shipping_fee_minor between 0 and 1000000000),
  free_shipping_above_minor bigint check (free_shipping_above_minor is null or free_shipping_above_minor between 0 and 1000000000),
  ship_states text[] not null default '{}',
  gst_registered boolean not null default false,
  prices_include_tax boolean not null default true,
  min_order_minor bigint not null default 0 check (min_order_minor between 0 and 1000000000),
  updated_at timestamptz not null default now(),
  -- ordering cannot open before the owner has set a delivery charge (0 is allowed)
  check (not checkout_enabled or shipping_fee_minor is not null)
);
insert into public.checkout_settings (id) values (1) on conflict do nothing;
create trigger checkout_settings_touch before update on public.checkout_settings for each row execute function public.touch_row();
create trigger checkout_settings_audit after insert or update or delete on public.checkout_settings for each row execute function public.audit_row();

alter table public.checkout_settings enable row level security;
revoke all on public.checkout_settings from anon;
create policy staff_read on public.checkout_settings for select to authenticated using (public.is_staff());
create policy owner_update on public.checkout_settings for update to authenticated using (public.has_role('owner')) with check (public.has_role('owner'));
revoke insert, delete on public.checkout_settings from authenticated;

-- What shoppers may know about checkout (all of it is shown at checkout anyway).
create or replace view public.public_checkout_settings as
select checkout_enabled, shipping_fee_minor, free_shipping_above_minor, ship_states, gst_registered, prices_include_tax, min_order_minor
from public.checkout_settings where id = 1;
grant select on public.public_checkout_settings to anon, authenticated;

-- p_items: [{ "product_id": "<uuid>", "quantity": 1, "seen_price_minor": 125000 }, ...]
create or replace function public.quote_cart(p_items jsonb, p_state text default null) returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare
  s public.public_checkout_settings;
  r record;
  p public.public_products;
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
    subtotal := subtotal + line_total;
    if s.gst_registered then
      if s.prices_include_tax then tax_in := tax_in + round(line_total * p.tax_rate_bp::numeric / (10000 + p.tax_rate_bp));
      else tax_add := tax_add + round(line_total * p.tax_rate_bp::numeric / 10000);
      end if;
    end if;
  end loop;

  if jsonb_array_length(lines) = 0 then problems := array_append(problems, 'empty'); end if;
  if any_problem then problems := array_append(problems, 'line_problems'); end if;
  if not s.checkout_enabled then problems := array_append(problems, 'ordering_closed'); end if;
  if s.shipping_fee_minor is null then
    problems := array_append(problems, 'shipping_not_set');
  else
    shipping := case when s.free_shipping_above_minor is not null and subtotal >= s.free_shipping_above_minor then 0 else s.shipping_fee_minor end;
  end if;
  if coalesce(p_state, '') <> '' and cardinality(s.ship_states) > 0 and not (p_state = any (s.ship_states)) then
    problems := array_append(problems, 'state_not_served');
  end if;
  if jsonb_array_length(lines) > 0 and subtotal < s.min_order_minor then problems := array_append(problems, 'below_minimum'); end if;

  return jsonb_build_object(
    'lines', lines,
    'subtotal_minor', subtotal,
    'shipping_minor', shipping,
    'tax_minor', case when s.gst_registered then case when s.prices_include_tax then tax_in else tax_add end end,
    'tax_included', s.gst_registered and s.prices_include_tax,
    'total_minor', subtotal + coalesce(shipping, 0) + case when s.gst_registered and not s.prices_include_tax then tax_add else 0 end,
    'problems', to_jsonb(problems),
    'can_checkout', cardinality(problems) = 0
  );
end $$;

revoke all on function public.quote_cart(jsonb, text) from public;
grant execute on function public.quote_cart(jsonb, text) to anon, authenticated;
