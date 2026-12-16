-- Phase 3 Part B: media library (Supabase Storage), brand models, Placement Studio,
-- showroom configuration, website content, CSV import.

-- ---------------------------------------------------------------- media library
create table public.media_assets (
  id uuid primary key default gen_random_uuid(),
  bucket text not null default 'media',
  path text,                                   -- object path in Storage (null for files shipped with the site)
  url text not null check (length(url) between 1 and 600 and url !~ '[\s<>"]'),
  name text not null default '' check (length(name) <= 160),
  kind text not null default 'product' check (kind in ('product', 'jewellery', 'model', 'showroom', 'brand')),
  alt text not null default '' check (length(alt) <= 200),
  width int check (width is null or width > 0),
  height int check (height is null or height > 0),
  bytes int check (bytes is null or bytes >= 0),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  deleted_at timestamptz
);
create index media_assets_kind_idx on public.media_assets (kind, created_at desc) where deleted_at is null;
alter table public.media_assets enable row level security;
revoke all on public.media_assets from anon;
create policy staff_read on public.media_assets for select to authenticated using (public.is_staff());
create policy media_insert on public.media_assets for insert to authenticated with check (public.has_role('owner', 'product_manager'));
create policy media_update on public.media_assets for update to authenticated
  using (public.has_role('owner', 'product_manager')) with check (public.has_role('owner', 'product_manager'));
create policy media_delete on public.media_assets for delete to authenticated using (public.has_role('owner'));
create trigger media_assets_audit after insert or update or delete on public.media_assets for each row execute function public.audit_row();

-- Storage bucket: public read (the website shows these photos), images only, 5 MB each.
-- Skipped where the storage schema is not present (local tests).
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('media', 'media', true, 5242880, array['image/webp', 'image/jpeg', 'image/png'])
    on conflict (id) do update set public = true, file_size_limit = 5242880, allowed_mime_types = array['image/webp', 'image/jpeg', 'image/png'];
    execute $p$create policy media_upload on storage.objects for insert to authenticated
      with check (bucket_id = 'media' and public.has_role('owner', 'product_manager'))$p$;
    execute $p$create policy media_replace on storage.objects for update to authenticated
      using (bucket_id = 'media' and public.has_role('owner', 'product_manager'))$p$;
    execute $p$create policy media_remove on storage.objects for delete to authenticated
      using (bucket_id = 'media' and public.has_role('owner'))$p$;
  end if;
end $$;

-- ---------------------------------------------------------------- models and poses
alter table public.model_poses
  add column image_url text check (image_url is null or image_url !~ '[\s<>"]'),
  add column medium_url text check (medium_url is null or medium_url !~ '[\s<>"]'),
  add column thumb_url text check (thumb_url is null or thumb_url !~ '[\s<>"]');

-- A pose can only be published when the model's commercial-use permission is recorded.
create or replace function public.guard_pose_publish() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.status = 'published' and not exists (
       select 1 from public.virtual_models m where m.id = new.model_id and m.usage_permission_confirmed and m.deleted_at is null) then
    raise exception 'Confirm the model''s permission for commercial use before publishing' using errcode = '23514';
  end if;
  if new.status = 'published' and new.image_url is null then
    raise exception 'Add the pose photo before publishing' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger model_poses_guard before insert or update on public.model_poses for each row execute function public.guard_pose_publish();
create trigger model_poses_touch before update on public.model_poses for each row execute function public.touch_row();
create trigger virtual_models_audit after insert or update or delete on public.virtual_models for each row execute function public.audit_row();

-- ---------------------------------------------------------------- placements
alter table public.jewellery_placements
  add column src text not null default '' check (src !~ '[\s<>"]');

-- Jewellery is only placed on clean photos (no jewellery already in the photo).
create or replace function public.guard_placement() returns trigger
language plpgsql set search_path = public as $$
begin
  if not exists (select 1 from public.model_poses where id = new.pose_id and kind = 'clean') then
    raise exception 'Jewellery can only be placed on a clean model photo, not on a photo that already shows jewellery' using errcode = '23514';
  end if;
  if new.status = 'published' and new.src = '' then
    raise exception 'Choose a jewellery cut-out before publishing' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger jewellery_placements_guard before insert or update on public.jewellery_placements for each row execute function public.guard_placement();

create or replace function public.publish_placement(p_id uuid) returns void
language plpgsql security invoker set search_path = public as $$
declare pl public.jewellery_placements;
begin
  if not public.has_role('owner', 'product_manager') then
    raise exception 'Not allowed to publish placements' using errcode = '42501';
  end if;
  select * into pl from public.jewellery_placements where id = p_id for update;
  if not found then raise exception 'Placement not found' using errcode = 'P0002'; end if;
  -- the previously published version for the same piece and slot goes back to draft
  update public.jewellery_placements set status = 'draft'
   where id <> p_id and product_id = pl.product_id and pose_id = pl.pose_id and slot = pl.slot
     and coalesce(side, '') = coalesce(pl.side, '') and status = 'published';
  update public.jewellery_placements set status = 'published', version = version + 1 where id = p_id;
end $$;

create or replace function public.unpublish_placement(p_id uuid) returns void
language plpgsql security invoker set search_path = public as $$
begin
  if not public.has_role('owner', 'product_manager') then
    raise exception 'Not allowed to change placements' using errcode = '42501';
  end if;
  update public.jewellery_placements set status = 'draft' where id = p_id;
  if not found then raise exception 'Placement not found' using errcode = 'P0002'; end if;
end $$;

-- ---------------------------------------------------------------- showroom & content
-- Content keys the website reads. Plain text only (HTML is rejected by the table check).
insert into public.website_content (key, title, body, status) values
  ('announcement', 'Announcement bar', '', 'draft'),
  ('story.title', 'Our Story heading', '', 'draft'),
  ('story.body', 'Our Story text', '', 'draft'),
  ('contact.address', 'Store address', '', 'draft'),
  ('contact.phone', 'Phone', '', 'draft'),
  ('contact.email', 'Email', '', 'draft'),
  ('contact.hours', 'Opening hours', '', 'draft'),
  ('contact.whatsapp', 'WhatsApp number', '', 'draft')
on conflict (key) do nothing;
create trigger website_content_audit after insert or update or delete on public.website_content for each row execute function public.audit_row();

-- one published showroom configuration: { "category_order": [slug...], "hidden": [slug...], "default_look": "..." }
insert into public.showroom_configurations (status, config, published_at)
select 'published', '{"category_order": [], "hidden": []}'::jsonb, now()
where not exists (select 1 from public.showroom_configurations where status = 'published');

create or replace function public.publish_showroom(p_config jsonb, p_intro_enabled boolean, p_intro_ms int) returns void
language plpgsql security invoker set search_path = public as $$
begin
  if not public.has_role('owner') then
    raise exception 'Only the owner can publish the showroom' using errcode = '42501';
  end if;
  if jsonb_typeof(p_config -> 'category_order') is distinct from 'array' or jsonb_typeof(p_config -> 'hidden') is distinct from 'array' then
    raise exception 'Invalid showroom configuration' using errcode = '22023';
  end if;
  update public.showroom_configurations set status = 'draft' where status = 'published';
  insert into public.showroom_configurations (status, config, published_at) values ('published', p_config, now());
  update public.website_settings set intro_enabled = p_intro_enabled, intro_duration_ms = p_intro_ms,
    default_look = nullif(p_config ->> 'default_look', '') where id = 1;
end $$;

-- website settings (intro animation) are the owner's; content stays with owner + product manager
drop policy if exists catalogue_update on public.website_settings;
create policy owner_update on public.website_settings for update to authenticated using (public.has_role('owner')) with check (public.has_role('owner'));

-- ---------------------------------------------------------------- CSV import (all rows or none)
create or replace function public.import_products(p_rows jsonb) returns int
language plpgsql security invoker set search_path = public as $$
declare
  r jsonb;
  pid uuid;
  n int := 0;
begin
  if not public.has_role('owner', 'product_manager') then
    raise exception 'Not allowed to import products' using errcode = '42501';
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 2000 then
    raise exception 'Send up to 2000 rows' using errcode = '22023';
  end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    select id into pid from public.products where sku = r ->> 'sku' and deleted_at is null;
    perform public.save_product(pid, r);
    n := n + 1;
  end loop;
  return n;
end $$;

-- ---------------------------------------------------------------- public read surface
-- The studio model the website shows: the default active model's first published clean pose.
create or replace view public.public_studio_pose as
select p.id, p.slug, p.label, p.image_url, coalesce(p.medium_url, p.image_url) as medium_url, coalesce(p.thumb_url, p.image_url) as thumb_url,
  p.width, p.height, p.face, m.name as model_name
from public.model_poses p
join public.virtual_models m on m.id = p.model_id and m.is_active and m.is_default and m.usage_permission_confirmed and m.deleted_at is null
where p.kind = 'clean' and p.status = 'published'
order by p.display_order, p.created_at
limit 1;

create or replace view public.public_placements as
select pl.product_id, pp.legacy_id, pp.slug as product_slug, pl.slot, pl.side, pl.src, pl.x, pl.y, pl.w, pl.h,
  pl.rotation, pl.opacity, pl.z, pl.flip_x, pl.flip_y
from public.jewellery_placements pl
join public.public_studio_pose sp on sp.id = pl.pose_id
join public.public_products pp on pp.id = pl.product_id
where pl.status = 'published' and pl.src <> '';

create or replace view public.public_content as
select key, body from public.website_content where status = 'published' and body <> '';

create or replace view public.public_showroom as
select config, published_at from public.showroom_configurations where status = 'published';

grant select on public.public_studio_pose, public.public_placements, public.public_content, public.public_showroom to anon, authenticated;

-- ---------------------------------------------------------------- grants
revoke all on function public.publish_placement(uuid), public.unpublish_placement(uuid), public.publish_showroom(jsonb, boolean, int),
  public.import_products(jsonb) from public, anon;
grant execute on function public.publish_placement(uuid), public.unpublish_placement(uuid), public.publish_showroom(jsonb, boolean, int),
  public.import_products(jsonb) to authenticated;
revoke execute on function public.guard_pose_publish(), public.guard_placement() from public, anon, authenticated;
