-- Phase 5.3: try-on assets managed in the admin, and anonymous try-on usage counts.
-- Assets: a transparent image per product and kind, with its size and offset relative to the face / neck / finger / wrist.
-- Usage: daily counts only (no people, devices, photos, landmarks or IP addresses are stored).

create table public.tryon_assets (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  slot text not null check (slot in ('earrings', 'necklace', 'ring', 'bracelet', 'bangles')),
  image_url text not null check (image_url ~ '^(https://|images/)' and image_url !~ '[\s<>"]'),
  image_left_url text check (image_left_url is null or (image_left_url ~ '^(https://|images/)' and image_left_url !~ '[\s<>"]')),
  aspect numeric not null check (aspect between 0.05 and 20),
  scale numeric not null check (scale between 0.02 and 6),
  dx numeric not null default 0 check (dx between -5 and 5),
  dy numeric not null default 0 check (dy between -5 and 5),
  rot numeric not null default 0 check (rot between -3.2 and 3.2),
  status text not null default 'draft' check (status in ('draft', 'published')),
  notes text not null default '' check (length(notes) <= 300 and notes !~ '[<>]'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (product_id, slot)
);
create trigger tryon_assets_touch before update on public.tryon_assets for each row execute function public.touch_row();
create trigger tryon_assets_audit after insert or update or delete on public.tryon_assets for each row execute function public.audit_row();
alter table public.tryon_assets enable row level security;
revoke all on public.tryon_assets from anon, authenticated;
grant select on public.tryon_assets to anon, authenticated;
grant insert, update, delete on public.tryon_assets to authenticated;
-- shoppers see published assets of products that are on sale
create policy published_read on public.tryon_assets for select to anon, authenticated
  using (status = 'published' and exists (select 1 from public.public_products p where p.id = product_id));
create policy staff_read on public.tryon_assets for select to authenticated using (public.is_staff());
create policy catalogue_write on public.tryon_assets for insert to authenticated with check (public.has_role('owner', 'product_manager'));
create policy catalogue_update on public.tryon_assets for update to authenticated using (public.has_role('owner', 'product_manager')) with check (public.has_role('owner', 'product_manager'));
create policy owner_delete on public.tryon_assets for delete to authenticated using (public.has_role('owner', 'product_manager'));

-- ---------------------------------------------------------------- anonymous usage counts
create table public.tryon_usage_daily (
  day date not null,
  product_id uuid references public.products (id) on delete cascade,
  mode text not null check (mode in ('model', 'photo', 'camera')),
  event text not null check (event in ('open', 'camera_started', 'photo_used', 'tried', 'added_to_bag', 'saved_picture', 'shared', 'saved_look', 'not_found')),
  count int not null default 0 check (count >= 0)
);
create unique index tryon_usage_daily_key on public.tryon_usage_daily (day, coalesce(product_id, '00000000-0000-0000-0000-000000000000'::uuid), mode, event);
alter table public.tryon_usage_daily enable row level security;
revoke all on public.tryon_usage_daily from anon, authenticated;
grant select on public.tryon_usage_daily to authenticated;
create policy staff_read on public.tryon_usage_daily for select to authenticated using (public.is_staff());

-- one counter step; unknown values are ignored, so nothing else can be written through it
create or replace function public.count_tryon(p_event text, p_mode text, p_product uuid default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_event not in ('open', 'camera_started', 'photo_used', 'tried', 'added_to_bag', 'saved_picture', 'shared', 'saved_look', 'not_found')
     or p_mode not in ('model', 'photo', 'camera') then return; end if;
  if p_product is not null and not exists (select 1 from public.products where id = p_product) then p_product := null; end if;
  insert into public.tryon_usage_daily (day, product_id, mode, event, count)
  values ((now() at time zone 'Asia/Kolkata')::date, p_product, p_mode, p_event, 1)
  on conflict (day, coalesce(product_id, '00000000-0000-0000-0000-000000000000'::uuid), mode, event) do update set count = public.tryon_usage_daily.count + 1;
end $$;
revoke execute on function public.count_tryon(text, text, uuid) from public;
grant execute on function public.count_tryon(text, text, uuid) to anon, authenticated;

-- readiness and usage for the admin dashboard (staff only)
create or replace function public.tryon_overview(p_days int default 30) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not public.is_staff() then null else jsonb_build_object(
    'assets', (select coalesce(jsonb_agg(jsonb_build_object('product_id', a.product_id, 'slot', a.slot, 'status', a.status)), '[]') from public.tryon_assets a),
    'usage', (select coalesce(jsonb_agg(jsonb_build_object('mode', u.mode, 'event', u.event, 'count', u.c)), '[]')
              from (select mode, event, sum(count)::int c from public.tryon_usage_daily
                    where day > (now() at time zone 'Asia/Kolkata')::date - greatest(1, least(p_days, 366)) group by mode, event) u),
    'by_product', (select coalesce(jsonb_agg(jsonb_build_object('product_id', u.product_id, 'tried', u.tried, 'added', u.added) order by u.tried desc), '[]')
              from (select product_id, sum(count) filter (where event = 'tried')::int tried, sum(count) filter (where event = 'added_to_bag')::int added
                    from public.tryon_usage_daily where product_id is not null
                      and day > (now() at time zone 'Asia/Kolkata')::date - greatest(1, least(p_days, 366)) group by product_id) u)
  ) end
$$;
revoke execute on function public.tryon_overview(int) from public, anon;
grant execute on function public.tryon_overview(int) to authenticated;
