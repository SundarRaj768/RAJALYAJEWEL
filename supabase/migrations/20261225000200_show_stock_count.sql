-- Owner's choice: show "Only 2 left" on the shop, or just "In stock".
alter table public.website_settings add column if not exists show_stock_count boolean not null default true;

create or replace view public.public_settings as
  select b.business_name, b.tagline, b.logo_url, b.theme, b.contact, b.social,
         w.intro_enabled, w.intro_duration_ms, w.default_look, w.show_stock_count
  from public.brand_settings b cross join public.website_settings w;

-- the shop's views stay read only
revoke insert, update, delete, truncate on public.public_settings from anon, authenticated, public;
grant select on public.public_settings to anon, authenticated;
