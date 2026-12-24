-- Permanent delete of a product (owner only, through the existing catalogue_delete policy).
-- A product that appears in any order can never be removed: the order history must keep it.
-- (order_items.product_id would otherwise be set to null and the order would lose its piece.)
create or replace function public.products_keep_ordered()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.order_items oi where oi.product_id = old.id) then
    raise exception 'This piece is part of an order, so it cannot be deleted. Archive it instead.'
      using errcode = 'P0001';
  end if;
  return old;
end $$;
revoke all on function public.products_keep_ordered() from public, anon, authenticated;

drop trigger if exists products_keep_ordered on public.products;
create trigger products_keep_ordered before delete on public.products
  for each row execute function public.products_keep_ordered();

-- How many order lines use this product (owner only, who alone may delete); 0 means it may be deleted.
create or replace function public.product_order_count(p_id uuid)
returns integer language sql stable security definer set search_path = public as $$
  select case when public.has_role('owner')
    then (select count(*)::int from public.order_items where product_id = p_id) else null end
$$;
revoke all on function public.product_order_count(uuid) from public, anon;
grant execute on function public.product_order_count(uuid) to authenticated;
