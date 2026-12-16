-- Catalogue: categories, collections, products, variants, images, tags, specs, relations, costs.

-- Every new auth user gets a profile. A profile without a role has no admin access.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, coalesce(new.email, ''), coalesce(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

create table public.product_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 80),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description text not null default '' check (length(description) <= 500),
  icon text check (icon is null or icon ~ '^[a-z0-9-]{1,40}$'),
  image_url text,
  display_order int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  updated_by uuid,
  deleted_at timestamptz
);
create index product_categories_order_idx on public.product_categories (display_order) where deleted_at is null;

create table public.collections (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 80),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description text not null default '' check (length(description) <= 1000),
  image_url text,
  display_order int not null default 0,
  is_published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  updated_by uuid,
  deleted_at timestamptz
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  legacy_id text unique check (legacy_id is null or legacy_id ~ '^[a-z0-9-]{2,60}$'),
  sku text not null unique check (sku ~ '^[A-Z0-9][A-Z0-9-]{2,39}$'),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (length(btrim(name)) between 1 and 120),
  category_id uuid not null references public.product_categories (id),
  description text not null default '' check (length(description) <= 4000),
  material text not null default '' check (length(material) <= 200),
  plating text not null default '' check (length(plating) <= 120),
  colour text not null default '' check (length(colour) <= 120),
  stone_type text not null default '' check (length(stone_type) <= 120),
  design_style text not null default 'traditional' check (design_style in ('temple', 'kundan', 'diamond', 'traditional', 'bridal', 'antique', 'contemporary')),
  occasion text not null default 'festive' check (occasion in ('daily', 'office', 'festive', 'party', 'wedding')),
  weight_grams numeric(10, 3) check (weight_grams is null or weight_grams >= 0),
  dimensions text not null default '' check (length(dimensions) <= 200),
  size text not null default '' check (length(size) <= 80),
  care text not null default '' check (length(care) <= 1000),
  -- pricing (paise)
  price_minor bigint not null check (price_minor >= 0),
  mrp_minor bigint check (mrp_minor is null or mrp_minor >= price_minor),
  promo_price_minor bigint check (promo_price_minor is null or (promo_price_minor >= 0 and promo_price_minor <= price_minor)),
  promo_starts_at timestamptz,
  promo_ends_at timestamptz,
  tax_rate_bp int not null default 300 check (tax_rate_bp between 0 and 10000),
  discount_percent numeric(5, 2) generated always as (
    case when mrp_minor is not null and mrp_minor > 0 and mrp_minor > price_minor
      then round((mrp_minor - price_minor) * 100.0 / mrp_minor, 2) else 0 end
  ) stored,
  -- merchandising
  video_url text check (video_url is null or video_url ~ '^https://[^\s<>"]+$'),
  low_stock_threshold int not null default 2 check (low_stock_threshold >= 0),
  made_to_order boolean not null default false,
  is_featured boolean not null default false,
  is_new_arrival boolean not null default false,
  is_bestseller boolean not null default false,
  status public.product_status not null default 'draft',
  published_at timestamptz,
  -- photographed look this piece appears in (Phase 2 studio); placements move to jewellery_placements in Part B
  model_look text check (model_look is null or model_look ~ '^[a-z0-9-]{1,60}$'),
  model_box jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  updated_by uuid,
  deleted_at timestamptz,
  constraint products_promo_window check (
    promo_price_minor is null
    or (promo_starts_at is not null and promo_ends_at is not null and promo_ends_at > promo_starts_at)
  )
);
create index products_category_idx on public.products (category_id) where deleted_at is null;
create index products_status_idx on public.products (status) where deleted_at is null;
create index products_flags_idx on public.products (is_featured, is_new_arrival) where status = 'active' and deleted_at is null;
create index products_name_idx on public.products (lower(name));

-- publishing timestamps
create or replace function public.product_publish_stamp() returns trigger
language plpgsql as $$
begin
  if new.status = 'active' and (tg_op = 'INSERT' or old.status <> 'active') then new.published_at := now(); end if;
  if new.status in ('draft', 'archived') then new.published_at := null; end if;
  if new.status = 'archived' and new.deleted_at is null and tg_op = 'UPDATE' and old.status <> 'archived' then
    new.is_featured := false;
  end if;
  return new;
end $$;
create trigger products_publish before insert or update on public.products for each row execute function public.product_publish_stamp();

-- Internal purchase cost, kept apart so no public API can select it.
create table public.product_costs (
  product_id uuid primary key references public.products (id) on delete cascade,
  purchase_cost_minor bigint not null check (purchase_cost_minor >= 0),
  updated_at timestamptz not null default now(),
  updated_by uuid
);

create table public.collection_products (
  collection_id uuid not null references public.collections (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  display_order int not null default 0,
  created_at timestamptz not null default now(),
  primary key (collection_id, product_id)
);
create index collection_products_product_idx on public.collection_products (product_id);

create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  sku text not null unique check (sku ~ '^[A-Z0-9][A-Z0-9-]{2,39}$'),
  name text not null check (length(btrim(name)) between 1 and 80),
  size text not null default '',
  colour text not null default '',
  price_minor bigint check (price_minor is null or price_minor >= 0),
  mrp_minor bigint check (mrp_minor is null or mrp_minor >= coalesce(price_minor, 0)),
  is_active boolean not null default true,
  display_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  updated_by uuid
);
create index product_variants_product_idx on public.product_variants (product_id);

create table public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  url text not null check (length(url) between 1 and 500 and url !~ '[\s<>"]'),
  alt text not null default '' check (length(alt) <= 200),
  kind text not null default 'gallery' check (kind in ('main', 'thumb', 'detail', 'cutout', 'gallery')),
  display_order int not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);
create index product_images_product_idx on public.product_images (product_id, display_order);

create table public.product_tags (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(btrim(name)) between 1 and 40),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  created_at timestamptz not null default now()
);
create table public.product_tag_mappings (
  product_id uuid not null references public.products (id) on delete cascade,
  tag_id uuid not null references public.product_tags (id) on delete cascade,
  primary key (product_id, tag_id)
);

create table public.product_specifications (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  label text not null check (length(btrim(label)) between 1 and 60),
  value text not null check (length(value) <= 300),
  display_order int not null default 0
);
create index product_specifications_product_idx on public.product_specifications (product_id);

create table public.related_products (
  product_id uuid not null references public.products (id) on delete cascade,
  related_id uuid not null references public.products (id) on delete cascade,
  relation text not null default 'matching' check (relation in ('matching', 'similar', 'pairing')),
  primary key (product_id, related_id, relation),
  check (product_id <> related_id)
);

create trigger product_categories_touch before update on public.product_categories for each row execute function public.touch_row();
create trigger collections_touch before update on public.collections for each row execute function public.touch_row();
create trigger products_touch before update on public.products for each row execute function public.touch_row();
create trigger product_costs_touch before update on public.product_costs for each row execute function public.touch_row();
create trigger product_variants_touch before update on public.product_variants for each row execute function public.touch_row();

create trigger products_audit after insert or update or delete on public.products for each row execute function public.audit_row();
create trigger product_costs_audit after insert or update on public.product_costs for each row execute function public.audit_row();
create trigger product_categories_audit after insert or update or delete on public.product_categories for each row execute function public.audit_row();
create trigger collections_audit after insert or update or delete on public.collections for each row execute function public.audit_row();
create trigger product_variants_audit after insert or update or delete on public.product_variants for each row execute function public.audit_row();
