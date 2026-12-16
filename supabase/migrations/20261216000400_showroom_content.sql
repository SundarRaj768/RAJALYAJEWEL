-- Virtual showroom, brand models, placements, website content and settings.
-- (Admin screens for these arrive in Phase 3 Part B; the schema is created now.)

create table public.virtual_models (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 80),
  description text not null default '' check (length(description) <= 500),
  outfit_colour text not null default '',
  background_type text not null default 'studio' check (background_type in ('studio', 'showroom', 'plain', 'transparent')),
  display_order int not null default 0,
  is_active boolean not null default true,
  is_default boolean not null default false,
  usage_permission_confirmed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  updated_by uuid,
  deleted_at timestamptz
);
create unique index virtual_models_one_default on public.virtual_models (is_default) where is_default and deleted_at is null;

create table public.model_poses (
  id uuid primary key default gen_random_uuid(),
  model_id uuid not null references public.virtual_models (id) on delete cascade,
  slug text not null check (slug ~ '^[a-z0-9-]{1,60}$'),
  label text not null,
  framing text not null default 'half_body' check (framing in ('full_body', 'half_body', 'face', 'neck', 'ear', 'wrist', 'hand')),
  -- clean = no jewellery in the photo (usable for overlays); look = photographed wearing jewellery
  kind text not null default 'look' check (kind in ('clean', 'look')),
  width int not null check (width > 0),
  height int not null check (height > 0),
  face jsonb,
  status public.publish_state not null default 'draft',
  display_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (model_id, slug)
);

create table public.model_assets (
  id uuid primary key default gen_random_uuid(),
  pose_id uuid not null references public.model_poses (id) on delete cascade,
  role text not null check (role in ('image', 'medium', 'thumb', 'blur', 'foreground_mask')),
  url text not null check (url !~ '[\s<>"]'),
  bytes int check (bytes is null or bytes >= 0),
  created_at timestamptz not null default now()
);

create table public.jewellery_assets (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  url text not null check (url !~ '[\s<>"]'),
  kind text not null default 'overlay' check (kind in ('overlay', 'overlay_left', 'overlay_right', 'cutout')),
  width int, height int,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);

create table public.jewellery_placements (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  pose_id uuid not null references public.model_poses (id) on delete cascade,
  asset_id uuid references public.jewellery_assets (id) on delete set null,
  slot text not null check (slot in ('necklace', 'earrings', 'bangleLeft', 'bangleRight', 'bracelet', 'ring', 'tikka')),
  side text check (side is null or side in ('left', 'right')),
  status public.publish_state not null default 'draft',
  x numeric(7, 5) not null check (x between -1 and 2),
  y numeric(7, 5) not null check (y between -1 and 2),
  w numeric(7, 5) not null check (w > 0 and w <= 3),
  h numeric(7, 5) not null check (h > 0 and h <= 3),
  scale numeric(6, 3) not null default 1 check (scale > 0 and scale <= 10),
  rotation numeric(6, 2) not null default 0 check (rotation between -360 and 360),
  opacity numeric(4, 3) not null default 1 check (opacity between 0 and 1),
  z int not null default 20 check (z between 0 and 100),
  flip_x boolean not null default false,
  flip_y boolean not null default false,
  mask_url text,
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  updated_by uuid
);
create unique index jewellery_placements_one_published
  on public.jewellery_placements (product_id, pose_id, slot, coalesce(side, '')) where status = 'published';

create table public.model_product_compatibility (
  product_id uuid not null references public.products (id) on delete cascade,
  pose_id uuid not null references public.model_poses (id) on delete cascade,
  is_compatible boolean not null default true,
  note text not null default '',
  primary key (product_id, pose_id)
);

create table public.showroom_configurations (
  id uuid primary key default gen_random_uuid(),
  status public.publish_state not null default 'draft',
  config jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  updated_by uuid,
  published_at timestamptz
);
create unique index showroom_configurations_one_published on public.showroom_configurations (status) where status = 'published';

create table public.showroom_assets (
  id uuid primary key default gen_random_uuid(),
  role text not null check (role in ('wall', 'floor', 'foreground', 'cabinet', 'pedestal', 'counter', 'background', 'banner')),
  url text not null check (url !~ '[\s<>"]'),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Brand and website settings (one row each). `theme` drives the site colours.
create table public.brand_settings (
  id smallint primary key default 1 check (id = 1),
  business_name text not null default 'Aurum & Ivory' check (length(btrim(business_name)) between 1 and 80),
  tagline text not null default '' check (length(tagline) <= 160),
  logo_url text,
  theme jsonb not null default '{"preset": "blush-pearl"}'::jsonb,
  contact jsonb not null default '{}'::jsonb,
  social jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
insert into public.brand_settings (id) values (1);

create table public.website_settings (
  id smallint primary key default 1 check (id = 1),
  intro_enabled boolean not null default true,
  intro_duration_ms int not null default 4200 check (intro_duration_ms between 0 and 15000),
  default_look text,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
insert into public.website_settings (id) values (1);

create table public.banners (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(title) <= 120),
  subtitle text not null default '' check (length(subtitle) <= 240),
  image_url text,
  link_url text check (link_url is null or link_url ~ '^(https://|/|#)'),
  starts_at timestamptz, ends_at timestamptz,
  status public.publish_state not null default 'draft',
  display_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at is null or starts_at is null or ends_at > starts_at)
);

create table public.featured_sections (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key ~ '^[a-z0-9-]{1,40}$'),
  title text not null default '',
  product_ids uuid[] not null default '{}',
  status public.publish_state not null default 'draft',
  updated_at timestamptz not null default now()
);

-- Plain text / markdown-like content only; HTML is rejected.
create table public.website_content (
  key text primary key check (key ~ '^[a-z0-9_.-]{1,60}$'),
  title text not null default '',
  body text not null default '' check (length(body) <= 20000 and body !~* '<\s*(script|iframe|object|embed|style|link)'),
  status public.publish_state not null default 'draft',
  updated_at timestamptz not null default now(),
  updated_by uuid
);

create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  message text not null check (length(message) between 1 and 200 and message !~ '[<>]'),
  starts_at timestamptz, ends_at timestamptz,
  status public.publish_state not null default 'draft',
  created_at timestamptz not null default now()
);

create trigger brand_settings_touch before update on public.brand_settings for each row execute function public.touch_row();
create trigger website_settings_touch before update on public.website_settings for each row execute function public.touch_row();
create trigger virtual_models_touch before update on public.virtual_models for each row execute function public.touch_row();
create trigger jewellery_placements_touch before update on public.jewellery_placements for each row execute function public.touch_row();
create trigger showroom_configurations_touch before update on public.showroom_configurations for each row execute function public.touch_row();

create trigger brand_settings_audit after update on public.brand_settings for each row execute function public.audit_row();
create trigger business_settings_audit after update on public.business_settings for each row execute function public.audit_row();
create trigger website_settings_audit after update on public.website_settings for each row execute function public.audit_row();
create trigger jewellery_placements_audit after insert or update or delete on public.jewellery_placements for each row execute function public.audit_row();
create trigger showroom_configurations_audit after insert or update or delete on public.showroom_configurations for each row execute function public.audit_row();
create trigger model_poses_audit after insert or update or delete on public.model_poses for each row execute function public.audit_row();
