-- Inventory: stock per product (and variant), every movement recorded, changes only through adjust_stock().

create table public.inventory (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  variant_id uuid references public.product_variants (id) on delete cascade,
  on_hand int not null default 0 check (on_hand >= 0),
  reserved int not null default 0 check (reserved >= 0),
  damaged int not null default 0 check (damaged >= 0),
  available int generated always as (on_hand - reserved) stored,
  updated_at timestamptz not null default now(),
  check (reserved <= on_hand),
  unique nulls not distinct (product_id, variant_id)
);
create index inventory_product_idx on public.inventory (product_id);

create table public.inventory_transactions (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  variant_id uuid references public.product_variants (id) on delete set null,
  txn_type public.stock_txn_type not null,
  quantity int not null check (quantity <> 0),
  on_hand_after int not null,
  reserved_after int not null,
  reason text not null default '' check (length(reason) <= 300),
  performed_by uuid default auth.uid(),
  created_at timestamptz not null default clock_timestamp()
);
create index inventory_transactions_product_idx on public.inventory_transactions (product_id, created_at desc);
create index inventory_transactions_created_idx on public.inventory_transactions (created_at desc);

create table public.stock_adjustments (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid not null references public.inventory_transactions (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  variant_id uuid references public.product_variants (id) on delete set null,
  quantity_delta int not null,
  adjustment_type public.stock_txn_type not null,
  reason text not null check (length(btrim(reason)) between 3 and 300),
  performed_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

create table public.business_settings (
  id smallint primary key default 1 check (id = 1),
  currency text not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
  default_tax_rate_bp int not null default 300 check (default_tax_rate_bp between 0 and 10000),
  default_low_stock_threshold int not null default 2 check (default_low_stock_threshold >= 0),
  allow_negative_stock boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
insert into public.business_settings (id) values (1);
create trigger business_settings_touch before update on public.business_settings for each row execute function public.touch_row();

-- every product gets a stock row
create or replace function public.product_inventory_row() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.inventory (product_id) values (new.id) on conflict do nothing;
  return new;
end $$;
create trigger products_inventory after insert on public.products for each row execute function public.product_inventory_row();

/*
  adjust_stock: the only way to change stock.
  - owner or inventory_manager only
  - locks the stock row, applies the movement, refuses negative stock
  - records the transaction, the adjustment (for adjustment/damaged) and an audit entry
  Quantity meaning by type:
    opening / received / returned : +q to on hand (q > 0)
    adjustment                    : +/-q to on hand (reason required)
    damaged                       : -q on hand, +q damaged (q > 0)
    reserved / released           : +q / -q reserved (q > 0)
*/
create or replace function public.adjust_stock(
  p_product_id uuid,
  p_type public.stock_txn_type,
  p_quantity int,
  p_reason text default '',
  p_variant_id uuid default null
) returns public.inventory
language plpgsql security definer set search_path = public as $$
declare
  inv public.inventory;
  before_row jsonb;
  d_on int := 0; d_res int := 0; d_dmg int := 0;
  txn_id uuid;
begin
  if not public.has_role('owner', 'inventory_manager') then
    raise exception 'Not allowed to change stock' using errcode = '42501';
  end if;
  if p_quantity is null or p_quantity = 0 then
    raise exception 'Quantity must not be zero' using errcode = '22023';
  end if;
  if p_type <> 'adjustment' and p_quantity < 0 then
    raise exception 'Quantity must be positive for %', p_type using errcode = '22023';
  end if;
  if p_type in ('adjustment', 'damaged') and length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'A reason is required for % entries', p_type using errcode = '22023';
  end if;
  if not exists (select 1 from public.products where id = p_product_id and deleted_at is null) then
    raise exception 'Product not found' using errcode = 'P0002';
  end if;

  insert into public.inventory (product_id, variant_id) values (p_product_id, p_variant_id) on conflict do nothing;
  select * into inv from public.inventory
    where product_id = p_product_id and variant_id is not distinct from p_variant_id for update;
  before_row := to_jsonb(inv);

  case p_type
    when 'opening', 'received', 'returned' then d_on := p_quantity;
    when 'adjustment' then d_on := p_quantity;
    when 'damaged' then d_on := -p_quantity; d_dmg := p_quantity;
    when 'reserved' then d_res := p_quantity;
    when 'released' then d_res := -p_quantity;
  end case;

  -- negative stock is never stored; allow_negative_stock is reserved for a future backorder rule
  if inv.on_hand + d_on < 0 or inv.reserved + d_res < 0 or inv.reserved + d_res > inv.on_hand + d_on then
    raise exception 'Not enough stock: % on hand, % reserved', inv.on_hand, inv.reserved using errcode = '23514';
  end if;

  update public.inventory
     set on_hand = on_hand + d_on, reserved = reserved + d_res, damaged = damaged + d_dmg, updated_at = now()
   where id = inv.id
   returning * into inv;

  insert into public.inventory_transactions (product_id, variant_id, txn_type, quantity, on_hand_after, reserved_after, reason)
  values (p_product_id, p_variant_id, p_type, case when p_type in ('damaged', 'released') then -p_quantity else p_quantity end,
          inv.on_hand, inv.reserved, coalesce(p_reason, ''))
  returning id into txn_id;

  if p_type in ('adjustment', 'damaged') then
    insert into public.stock_adjustments (transaction_id, product_id, variant_id, quantity_delta, adjustment_type, reason)
    values (txn_id, p_product_id, p_variant_id, d_on, p_type, p_reason);
  end if;

  perform public.write_audit('inventory.' || p_type, 'inventory', p_product_id::text, before_row, to_jsonb(inv));
  return inv;
end $$;

-- low-stock threshold lives on the product; this view joins them for the admin
create or replace view public.inventory_status with (security_invoker = true) as
select i.*, p.name, p.sku, p.status, p.low_stock_threshold, p.made_to_order,
  case
    when i.available <= 0 and p.made_to_order then 'made_to_order'
    when i.available <= 0 then 'out_of_stock'
    when i.available <= p.low_stock_threshold then 'low_stock'
    else 'in_stock'
  end as stock_status
from public.inventory i
join public.products p on p.id = i.product_id
where p.deleted_at is null;
