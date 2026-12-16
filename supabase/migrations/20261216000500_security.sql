-- Row Level Security for every table, and the public (anonymous) read surface.

-- 1. RLS on everything in public
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- Anonymous visitors never read tables directly; they use the public_* views below.
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('revoke all on table public.%I from anon', t);
  end loop;
end $$;

-- 2. Staff read access (any role), writes by role
-- catalogue: owner + product manager write; everyone on staff reads
do $$
declare t text;
begin
  foreach t in array array['product_categories', 'collections', 'products', 'collection_products', 'product_variants',
                           'product_images', 'product_tags', 'product_tag_mappings', 'product_specifications', 'related_products',
                           'virtual_models', 'model_poses', 'model_assets', 'jewellery_assets', 'jewellery_placements',
                           'model_product_compatibility', 'showroom_configurations', 'showroom_assets',
                           'banners', 'featured_sections', 'website_content', 'announcements', 'website_settings'] loop
    execute format('create policy staff_read on public.%I for select to authenticated using (public.is_staff())', t);
    execute format('create policy catalogue_insert on public.%I for insert to authenticated with check (public.has_role(''owner'', ''product_manager''))', t);
    execute format('create policy catalogue_update on public.%I for update to authenticated using (public.has_role(''owner'', ''product_manager'')) with check (public.has_role(''owner'', ''product_manager''))', t);
    execute format('create policy catalogue_delete on public.%I for delete to authenticated using (public.has_role(''owner''))', t);
  end loop;
end $$;

-- purchase cost: owner + product manager only, even for reading
create policy cost_read on public.product_costs for select to authenticated using (public.has_role('owner', 'product_manager'));
create policy cost_write on public.product_costs for insert to authenticated with check (public.has_role('owner', 'product_manager'));
create policy cost_update on public.product_costs for update to authenticated
  using (public.has_role('owner', 'product_manager')) with check (public.has_role('owner', 'product_manager'));

-- inventory: staff read; no direct writes (adjust_stock() only)
create policy staff_read on public.inventory for select to authenticated using (public.is_staff());
create policy staff_read on public.inventory_transactions for select to authenticated using (public.is_staff());
create policy staff_read on public.stock_adjustments for select to authenticated using (public.is_staff());
revoke insert, update, delete on public.inventory, public.inventory_transactions, public.stock_adjustments from authenticated;

-- settings: staff read, owner writes
create policy staff_read on public.brand_settings for select to authenticated using (public.is_staff());
create policy owner_update on public.brand_settings for update to authenticated using (public.has_role('owner')) with check (public.has_role('owner'));
create policy staff_read on public.business_settings for select to authenticated using (public.is_staff());
create policy owner_update on public.business_settings for update to authenticated using (public.has_role('owner')) with check (public.has_role('owner'));

-- profiles and roles: see yourself; the owner sees and manages everyone
create policy self_or_owner_read on public.profiles for select to authenticated using (id = auth.uid() or public.has_role('owner'));
create policy self_update on public.profiles for update to authenticated
  using (id = auth.uid() or public.has_role('owner')) with check (id = auth.uid() or public.has_role('owner'));
create policy self_or_owner_read on public.user_roles for select to authenticated using (user_id = auth.uid() or public.has_role('owner'));
create policy owner_insert on public.user_roles for insert to authenticated with check (public.has_role('owner'));
create policy owner_update on public.user_roles for update to authenticated using (public.has_role('owner')) with check (public.has_role('owner'));
create policy owner_delete on public.user_roles for delete to authenticated using (public.has_role('owner'));
-- staff cannot change their own kind/active flag unless owner
create or replace function public.protect_profile_flags() returns trigger
language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated', 'anon') and not public.has_role('owner') and (new.is_active <> old.is_active or new.kind <> old.kind or new.mfa_required <> old.mfa_required or new.email <> old.email) then
    raise exception 'Only an owner can change this' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger profiles_protect before update on public.profiles for each row execute function public.protect_profile_flags();

-- audit log: owner reads; nobody writes directly or edits
create policy owner_read on public.audit_logs for select to authenticated using (public.has_role('owner'));
revoke insert, update, delete, truncate on public.audit_logs from authenticated;

-- 3. Public read surface (views run as their owner and expose safe columns only)
create or replace view public.public_categories as
select id, name, slug, description, icon, image_url, display_order
from public.product_categories
where is_active and deleted_at is null;

create or replace view public.public_products as
select
  p.id, p.legacy_id, p.sku, p.slug, p.name, c.slug as category_slug, c.name as category_name,
  p.description, p.material, p.plating, p.colour, p.stone_type, p.design_style, p.occasion,
  p.weight_grams, p.dimensions, p.size, p.care,
  p.price_minor, p.mrp_minor, p.discount_percent, p.tax_rate_bp,
  case when p.promo_price_minor is not null and now() between p.promo_starts_at and p.promo_ends_at
       then p.promo_price_minor else p.price_minor end as effective_price_minor,
  p.video_url, p.is_featured, p.is_new_arrival, p.is_bestseller, p.made_to_order,
  p.model_look, p.model_box, p.published_at,
  coalesce(i.available, 0) as available,
  case
    when coalesce(i.available, 0) <= 0 and p.made_to_order then 'made_to_order'
    when coalesce(i.available, 0) <= 0 then 'out_of_stock'
    when coalesce(i.available, 0) <= p.low_stock_threshold then 'low_stock'
    else 'in_stock'
  end as stock_status
from public.products p
join public.product_categories c on c.id = p.category_id and c.is_active and c.deleted_at is null
left join public.inventory i on i.product_id = p.id and i.variant_id is null
where p.status = 'active' and p.deleted_at is null;

create or replace view public.public_product_images as
select pi.id, pi.product_id, pi.url, pi.alt, pi.kind, pi.display_order
from public.product_images pi
join public.public_products pp on pp.id = pi.product_id;

create or replace view public.public_collections as
select c.id, c.name, c.slug, c.description, c.image_url, c.display_order,
  coalesce(array_agg(cp.product_id order by cp.display_order) filter (where pp.id is not null), '{}') as product_ids
from public.collections c
left join public.collection_products cp on cp.collection_id = c.id
left join public.public_products pp on pp.id = cp.product_id
where c.is_published and c.deleted_at is null
group by c.id;

create or replace view public.public_related_products as
select r.product_id, r.related_id, r.relation
from public.related_products r
join public.public_products a on a.id = r.product_id
join public.public_products b on b.id = r.related_id;

create or replace view public.public_settings as
select b.business_name, b.tagline, b.logo_url, b.theme, b.contact, b.social,
  w.intro_enabled, w.intro_duration_ms, w.default_look
from public.brand_settings b cross join public.website_settings w;

grant select on public.public_categories, public.public_products, public.public_product_images,
  public.public_collections, public.public_related_products, public.public_settings to anon, authenticated;

-- 4. Functions callable from the API
revoke all on function public.adjust_stock(uuid, public.stock_txn_type, int, text, uuid) from public, anon;
grant execute on function public.adjust_stock(uuid, public.stock_txn_type, int, text, uuid) to authenticated;
grant execute on function public.current_app_role(), public.has_role(public.app_role[]), public.is_staff() to authenticated;
revoke execute on function public.audit_row(), public.handle_new_user(), public.product_inventory_row() from public, anon, authenticated;
