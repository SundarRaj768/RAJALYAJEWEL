-- Admin operations that touch several tables run as one transaction each.
-- They are SECURITY INVOKER: row level security still decides what the caller may do.

alter table public.inventory_transactions
  add constraint inventory_transactions_performed_by_fkey foreign key (performed_by) references public.profiles (id) on delete set null;

-- Only an owner may soft-delete (or restore) categories, collections and products.
create or replace function public.guard_soft_delete() returns trigger
language plpgsql as $$
begin
  -- checks apply to API callers; maintenance from the SQL editor or service role is not blocked
  if current_user in ('authenticated', 'anon') and new.deleted_at is distinct from old.deleted_at and not public.has_role('owner') then
    raise exception 'Only an owner can delete this' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger product_categories_guard before update on public.product_categories for each row execute function public.guard_soft_delete();
create trigger collections_guard before update on public.collections for each row execute function public.guard_soft_delete();
create trigger products_guard before update on public.products for each row execute function public.guard_soft_delete();

-- A product cannot go live without a main photo, and a category in use cannot be deleted.
create or replace function public.guard_publish() returns trigger
language plpgsql as $$
begin
  if new.status = 'active' and (tg_op = 'INSERT' or old.status <> 'active')
     and not exists (select 1 from public.product_images where product_id = new.id and kind = 'main') then
    raise exception 'Add a main photo before publishing' using errcode = '23514';
  end if;
  return new;
end $$;
create constraint trigger products_guard_publish after insert or update of status on public.products
  deferrable initially deferred for each row execute function public.guard_publish();

create or replace function public.guard_category_delete() returns trigger
language plpgsql as $$
begin
  if new.deleted_at is not null and old.deleted_at is null
     and exists (select 1 from public.products where category_id = new.id and deleted_at is null) then
    raise exception 'Move its products to another category first' using errcode = '23503';
  end if;
  return new;
end $$;
create trigger product_categories_guard_delete before update on public.product_categories for each row execute function public.guard_category_delete();

/*
  save_product(p_id, p): create (p_id null) or update a product with its images,
  collections and (for owners / product managers) purchase cost, in one transaction.
  `p` uses the same field names as the products table plus
  collection_ids uuid[], images [{url, kind, alt}], purchase_cost_minor.
*/
create or replace function public.save_product(p_id uuid, p jsonb) returns uuid
language plpgsql security invoker set search_path = public as $$
declare
  pid uuid := p_id;
  img jsonb;
  k int := 0;
begin
  if not public.has_role('owner', 'product_manager') then
    raise exception 'Not allowed to edit products' using errcode = '42501';
  end if;
  if pid is null then
    insert into public.products (sku, slug, name, category_id, description, material, plating, colour, stone_type, design_style, occasion,
      weight_grams, dimensions, size, care, price_minor, mrp_minor, promo_price_minor, promo_starts_at, promo_ends_at, tax_rate_bp,
      video_url, low_stock_threshold, made_to_order, is_featured, is_new_arrival, is_bestseller, status)
    values (p ->> 'sku', p ->> 'slug', p ->> 'name', (p ->> 'category_id')::uuid, coalesce(p ->> 'description', ''), coalesce(p ->> 'material', ''),
      coalesce(p ->> 'plating', ''), coalesce(p ->> 'colour', ''), coalesce(p ->> 'stone_type', ''), coalesce(p ->> 'design_style', 'traditional'),
      coalesce(p ->> 'occasion', 'festive'), (p ->> 'weight_grams')::numeric, coalesce(p ->> 'dimensions', ''), coalesce(p ->> 'size', ''),
      coalesce(p ->> 'care', ''), (p ->> 'price_minor')::bigint, (p ->> 'mrp_minor')::bigint, (p ->> 'promo_price_minor')::bigint,
      (p ->> 'promo_starts_at')::timestamptz, (p ->> 'promo_ends_at')::timestamptz, coalesce((p ->> 'tax_rate_bp')::int, 300),
      nullif(p ->> 'video_url', ''), coalesce((p ->> 'low_stock_threshold')::int, 2), coalesce((p ->> 'made_to_order')::boolean, false),
      coalesce((p ->> 'is_featured')::boolean, false), coalesce((p ->> 'is_new_arrival')::boolean, false), coalesce((p ->> 'is_bestseller')::boolean, false),
      coalesce(p ->> 'status', 'draft')::public.product_status)
    returning id into pid;
  else
    update public.products set
      sku = p ->> 'sku', slug = p ->> 'slug', name = p ->> 'name', category_id = (p ->> 'category_id')::uuid,
      description = coalesce(p ->> 'description', ''), material = coalesce(p ->> 'material', ''), plating = coalesce(p ->> 'plating', ''),
      colour = coalesce(p ->> 'colour', ''), stone_type = coalesce(p ->> 'stone_type', ''), design_style = coalesce(p ->> 'design_style', 'traditional'),
      occasion = coalesce(p ->> 'occasion', 'festive'), weight_grams = (p ->> 'weight_grams')::numeric, dimensions = coalesce(p ->> 'dimensions', ''),
      size = coalesce(p ->> 'size', ''), care = coalesce(p ->> 'care', ''), price_minor = (p ->> 'price_minor')::bigint,
      mrp_minor = (p ->> 'mrp_minor')::bigint, promo_price_minor = (p ->> 'promo_price_minor')::bigint,
      promo_starts_at = (p ->> 'promo_starts_at')::timestamptz, promo_ends_at = (p ->> 'promo_ends_at')::timestamptz,
      tax_rate_bp = coalesce((p ->> 'tax_rate_bp')::int, 300), video_url = nullif(p ->> 'video_url', ''),
      low_stock_threshold = coalesce((p ->> 'low_stock_threshold')::int, 2), made_to_order = coalesce((p ->> 'made_to_order')::boolean, false),
      is_featured = coalesce((p ->> 'is_featured')::boolean, false), is_new_arrival = coalesce((p ->> 'is_new_arrival')::boolean, false),
      is_bestseller = coalesce((p ->> 'is_bestseller')::boolean, false), status = coalesce(p ->> 'status', 'draft')::public.product_status
    where id = pid and deleted_at is null;
    if not found then raise exception 'Product not found' using errcode = 'P0002'; end if;
  end if;

  if p ? 'images' then
    delete from public.product_images where product_id = pid;
    for img in select * from jsonb_array_elements(p -> 'images') loop
      insert into public.product_images (product_id, url, alt, kind, display_order)
      values (pid, img ->> 'url', coalesce(img ->> 'alt', ''), coalesce(img ->> 'kind', 'gallery'), k);
      k := k + 1;
    end loop;
  end if;

  if p ? 'collection_ids' then
    delete from public.collection_products cp where cp.product_id = pid
      and not (cp.collection_id = any (array(select jsonb_array_elements_text(p -> 'collection_ids'))::uuid[]));
    insert into public.collection_products (collection_id, product_id)
      select c::uuid, pid from jsonb_array_elements_text(p -> 'collection_ids') c
      on conflict do nothing;
  end if;

  if p ? 'purchase_cost_minor' then
    if p -> 'purchase_cost_minor' = 'null'::jsonb then
      delete from public.product_costs where product_id = pid;
    else
      insert into public.product_costs (product_id, purchase_cost_minor) values (pid, (p ->> 'purchase_cost_minor')::bigint)
      on conflict (product_id) do update set purchase_cost_minor = excluded.purchase_cost_minor;
    end if;
  end if;
  return pid;
end $$;

create or replace function public.set_products_status(p_ids uuid[], p_status public.product_status) returns int
language plpgsql security invoker set search_path = public as $$
declare n int;
begin
  if not public.has_role('owner', 'product_manager') then
    raise exception 'Not allowed to edit products' using errcode = '42501';
  end if;
  update public.products set status = p_status where id = any (p_ids) and deleted_at is null and status <> p_status;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.set_products_category(p_ids uuid[], p_category uuid) returns int
language plpgsql security invoker set search_path = public as $$
declare n int;
begin
  if not public.has_role('owner', 'product_manager') then
    raise exception 'Not allowed to edit products' using errcode = '42501';
  end if;
  update public.products set category_id = p_category where id = any (p_ids) and deleted_at is null;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.duplicate_product(p_id uuid) returns uuid
language plpgsql security invoker set search_path = public as $$
declare
  src public.products;
  nid uuid;
  n int := 2;
  base text;
begin
  if not public.has_role('owner', 'product_manager') then
    raise exception 'Not allowed to edit products' using errcode = '42501';
  end if;
  select * into src from public.products where id = p_id and deleted_at is null;
  if not found then raise exception 'Product not found' using errcode = 'P0002'; end if;
  base := regexp_replace(src.sku, '-COPY[0-9]*$', '');
  while exists (select 1 from public.products where sku = left(base || '-COPY' || n, 40)) loop n := n + 1; end loop;
  insert into public.products (sku, slug, name, category_id, description, material, plating, colour, stone_type, design_style, occasion,
    weight_grams, dimensions, size, care, price_minor, mrp_minor, tax_rate_bp, video_url, low_stock_threshold, made_to_order,
    is_new_arrival, is_bestseller, status)
  select left(base || '-COPY' || n, 40), left(src.slug || '-copy-' || n, 80), left(src.name || ' (copy)', 120), src.category_id, src.description,
    src.material, src.plating, src.colour, src.stone_type, src.design_style, src.occasion, src.weight_grams, src.dimensions, src.size, src.care,
    src.price_minor, src.mrp_minor, src.tax_rate_bp, src.video_url, src.low_stock_threshold, src.made_to_order, src.is_new_arrival,
    src.is_bestseller, 'draft'
  returning id into nid;
  insert into public.product_images (product_id, url, alt, kind, display_order)
    select nid, url, alt, kind, display_order from public.product_images where product_id = p_id;
  insert into public.collection_products (collection_id, product_id)
    select collection_id, nid from public.collection_products where product_id = p_id;
  return nid;
end $$;

create or replace function public.save_collection(p_id uuid, p jsonb) returns uuid
language plpgsql security invoker set search_path = public as $$
declare cid uuid := p_id;
begin
  if not public.has_role('owner', 'product_manager') then
    raise exception 'Not allowed to edit collections' using errcode = '42501';
  end if;
  if cid is null then
    insert into public.collections (name, slug, description, image_url, display_order, is_published)
    values (p ->> 'name', p ->> 'slug', coalesce(p ->> 'description', ''), nullif(p ->> 'image_url', ''), coalesce((p ->> 'display_order')::int, 0),
            coalesce((p ->> 'is_published')::boolean, true))
    returning id into cid;
  else
    update public.collections set name = p ->> 'name', slug = p ->> 'slug', description = coalesce(p ->> 'description', ''),
      image_url = nullif(p ->> 'image_url', ''), display_order = coalesce((p ->> 'display_order')::int, 0),
      is_published = coalesce((p ->> 'is_published')::boolean, true)
    where id = cid and deleted_at is null;
    if not found then raise exception 'Collection not found' using errcode = 'P0002'; end if;
  end if;
  if p ? 'product_ids' then
    delete from public.collection_products where collection_id = cid;
    insert into public.collection_products (collection_id, product_id, display_order)
      select cid, x.id::uuid, x.ord - 1 from jsonb_array_elements_text(p -> 'product_ids') with ordinality as x(id, ord);
  end if;
  return cid;
end $$;

revoke all on function public.save_product(uuid, jsonb), public.set_products_status(uuid[], public.product_status),
  public.set_products_category(uuid[], uuid), public.duplicate_product(uuid), public.save_collection(uuid, jsonb) from public, anon;
grant execute on function public.save_product(uuid, jsonb), public.set_products_status(uuid[], public.product_status),
  public.set_products_category(uuid[], uuid), public.duplicate_product(uuid), public.save_collection(uuid, jsonb) to authenticated;

-- For Edge Functions running with the service role: record the real actor.
create or replace function public.write_audit_as(p_actor uuid, p_action text, p_entity text, p_entity_id text, p_new jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.audit_logs (actor_id, actor_email, action, entity, entity_id, new_value)
  values (p_actor, (select email from public.profiles where id = p_actor), p_action, p_entity, p_entity_id, p_new);
end $$;
revoke all on function public.write_audit_as(uuid, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.write_audit_as(uuid, text, text, text, jsonb) to service_role;
