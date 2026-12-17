-- SKUs made automatically from the category (NECK-001, EAR-001 …) when a product is saved without one.
-- An SKU typed by staff is kept as it is. Removed products still count, so a number is never reused.

create or replace function public.sku_prefix(p_slug text) returns text
language sql immutable set search_path = public as $$
  select case p_slug
    when 'necklaces' then 'NECK' when 'earrings' then 'EAR' when 'bangles' then 'BANG'
    when 'rings' then 'RING' when 'bracelets' then 'BRAC' when 'bridal' then 'BRID'
    when 'anklets' then 'ANKL' when 'pendants' then 'PEND' when 'chains' then 'CHAIN'
    else coalesce(nullif(left(upper(regexp_replace(coalesce(p_slug, ''), '[^a-zA-Z0-9]', '', 'g')), 4), ''), 'ITEM')
  end
$$;

revoke all on function public.sku_prefix(text) from public, anon;

-- the next free SKU for a category, without taking it (for the editor's preview)
create or replace function public.peek_sku(p_category uuid) returns text
language plpgsql stable security definer set search_path = public as $$
declare
  pre text;
  n int;
begin
  select public.sku_prefix(slug) into pre from public.product_categories where id = p_category;
  pre := coalesce(pre, 'ITEM');
  select coalesce(max((substring(sku from '^' || pre || '-([0-9]+)$'))::int), 0) + 1 into n
    from public.products where sku ~ ('^' || pre || '-[0-9]+$');
  return pre || '-' || lpad(n::text, 3, '0');
end $$;

-- staff only: the preview is not for the public
create or replace function public.next_sku(p_category uuid) returns text
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return public.peek_sku(p_category);
end $$;
revoke all on function public.next_sku(uuid) from public, anon;
grant execute on function public.next_sku(uuid) to authenticated;
revoke all on function public.peek_sku(uuid) from public, anon, authenticated;

create or replace function public.products_auto_sku() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(trim(new.sku), '') = '' then
    if tg_op = 'UPDATE' then
      new.sku := old.sku; -- an emptied SKU keeps the one it had
    else
      -- one at a time per category, so two products saved together never get the same number
      perform pg_advisory_xact_lock(hashtext('sku:' || coalesce(new.category_id::text, '')));
      new.sku := public.peek_sku(new.category_id);
    end if;
  end if;
  return new;
end $$;
revoke all on function public.products_auto_sku() from public, anon, authenticated;

drop trigger if exists products_auto_sku on public.products;
create trigger products_auto_sku before insert or update of sku on public.products
  for each row execute function public.products_auto_sku();
