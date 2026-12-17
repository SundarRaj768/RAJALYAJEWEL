-- Phase 4.7c: reviews. Only signed-in customers with a delivered order containing the piece can write one;
-- nothing is published until the owner or a product manager approves it. No reviews are ever seeded.

create table public.product_reviews (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  order_id uuid not null references public.orders (id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  title text not null default '' check (length(title) <= 80 and title !~ '[<>]'),
  body text not null check (length(btrim(body)) between 10 and 1000 and body !~ '[<>]'),
  author_name text not null check (length(author_name) between 1 and 40),
  status text not null default 'pending' check (status in ('pending', 'published', 'rejected')),
  reject_reason text not null default '' check (length(reject_reason) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  moderated_at timestamptz,
  moderated_by uuid references auth.users (id),
  unique (product_id, user_id)
);
create index product_reviews_product_idx on public.product_reviews (product_id) where status = 'published';
create trigger product_reviews_touch before update on public.product_reviews for each row execute function public.touch_row();
alter table public.product_reviews enable row level security;
revoke all on public.product_reviews from anon, authenticated;
-- the public sees published reviews, and only these columns (never who wrote it or which order)
grant select (id, product_id, rating, title, body, author_name, created_at, status) on public.product_reviews to anon, authenticated;
create policy published_read on public.product_reviews for select to anon, authenticated using (status = 'published');
create policy staff_read on public.product_reviews for select to authenticated using (public.is_staff());
-- writes only through submit_review / moderate_review

-- "Priya S." from the customer's own name; never their email
create or replace function public.review_author(p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(nullif(left(btrim(
    split_part(btrim(cp.full_name), ' ', 1) || case when position(' ' in btrim(cp.full_name)) > 0
      then ' ' || upper(left(btrim(substr(btrim(cp.full_name), position(' ' in btrim(cp.full_name)) + 1)), 1)) || '.' else '' end), 40), ''), 'Verified buyer')
  from (select 1) x left join public.customer_profiles cp on cp.user_id = p_user
$$;
revoke execute on function public.review_author(uuid) from public, anon, authenticated;

-- what the signed-in customer may do for this piece
create or replace function public.review_state(p_product uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  r public.product_reviews;
begin
  if auth.uid() is null then return jsonb_build_object('state', 'sign_in'); end if;
  select * into r from public.product_reviews where product_id = p_product and user_id = auth.uid();
  if found then
    return jsonb_build_object('state', r.status, 'review', jsonb_build_object('rating', r.rating, 'title', r.title, 'body', r.body, 'reject_reason', r.reject_reason));
  end if;
  if exists (select 1 from public.orders o join public.order_items i on i.order_id = o.id
             where o.user_id = auth.uid() and o.status = 'delivered' and i.product_id = p_product) then
    return jsonb_build_object('state', 'can_write');
  end if;
  return jsonb_build_object('state', 'not_bought');
end $$;
revoke execute on function public.review_state(uuid) from public, anon;
grant execute on function public.review_state(uuid) to authenticated;

create or replace function public.submit_review(p_product uuid, p_rating int, p_title text, p_body text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_order uuid;
begin
  if auth.uid() is null or public.is_staff() then
    raise exception 'Sign in with your customer account to write a review' using errcode = '42501';
  end if;
  select o.id into v_order from public.orders o join public.order_items i on i.order_id = o.id
    where o.user_id = auth.uid() and o.status = 'delivered' and i.product_id = p_product order by o.placed_at desc limit 1;
  if v_order is null then
    raise exception 'Reviews are open to customers once their order with this piece is delivered' using errcode = '42501';
  end if;
  if p_rating is null or p_rating not between 1 and 5 then raise exception 'Choose 1 to 5 stars' using errcode = '22023'; end if;
  if length(btrim(coalesce(p_body, ''))) not between 10 and 1000 then raise exception 'Write at least 10 characters' using errcode = '22023'; end if;
  if coalesce(p_title, '') ~ '[<>]' or p_body ~ '[<>]' then raise exception 'Remove < and > characters' using errcode = '22023'; end if;
  insert into public.product_reviews (product_id, user_id, order_id, rating, title, body, author_name)
  values (p_product, auth.uid(), v_order, p_rating, left(btrim(coalesce(p_title, '')), 80), btrim(p_body), public.review_author(auth.uid()))
  on conflict (product_id, user_id) do update
    set rating = excluded.rating, title = excluded.title, body = excluded.body, author_name = excluded.author_name,
        status = 'pending', reject_reason = '', moderated_at = null, moderated_by = null;
  return jsonb_build_object('state', 'pending');
end $$;
revoke execute on function public.submit_review(uuid, int, text, text) from public, anon;
grant execute on function public.submit_review(uuid, int, text, text) to authenticated;

create or replace function public.moderate_review(p_id uuid, p_status text, p_reason text default '') returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_role('owner', 'product_manager') then
    raise exception 'Only the owner or a product manager can approve reviews' using errcode = '42501';
  end if;
  if p_status not in ('published', 'rejected') then raise exception 'Choose publish or reject' using errcode = '22023'; end if;
  update public.product_reviews set status = p_status, reject_reason = case when p_status = 'rejected' then left(btrim(coalesce(p_reason, '')), 200) else '' end,
    moderated_at = now(), moderated_by = auth.uid()
  where id = p_id;
  if not found then raise exception 'Review not found' using errcode = 'P0002'; end if;
  perform public.write_audit('review.' || p_status, 'product_reviews', p_id::text, null, jsonb_build_object('reason', p_reason));
end $$;
revoke execute on function public.moderate_review(uuid, text, text) from public, anon;
grant execute on function public.moderate_review(uuid, text, text) to authenticated;

-- staff list with the product name (customer email stays out)
create or replace function public.admin_reviews(p_status text) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not public.is_staff() then null else coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id, 'product_id', r.product_id, 'product_name', p.name, 'rating', r.rating, 'title', r.title, 'body', r.body,
    'author_name', r.author_name, 'status', r.status, 'reject_reason', r.reject_reason, 'created_at', r.created_at, 'order_number', o.order_number
  ) order by r.created_at desc), '[]') end
  from public.product_reviews r join public.products p on p.id = r.product_id join public.orders o on o.id = r.order_id
  where r.status = p_status
$$;
revoke execute on function public.admin_reviews(text) from public, anon;
grant execute on function public.admin_reviews(text) to authenticated;
