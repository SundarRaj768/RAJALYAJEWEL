-- Shop banners: a slider of photos above the shop, each linking to a piece or a category.
-- The table came with Part A; this adds the public view (published, inside its dates, with a photo),
-- safe links and photos, and an audit trail. Staff policies (owner + product manager write,
-- owner deletes) were set up for banners with the other catalogue tables.

-- photos: a stored upload (https) or a file of the website; links: a page of this website only
alter table public.banners add constraint banners_image_url_safe
  check (image_url is null or image_url ~ '^(https://[^\s"<>]+|images/[A-Za-z0-9/_.-]+)$');
alter table public.banners drop constraint if exists banners_link_url_check;
alter table public.banners add constraint banners_link_url_safe
  check (link_url is null or link_url ~ '^#/(product|shop)/[a-z0-9][a-z0-9-]{0,80}$');

create or replace view public.public_banners as
  select id, title, subtitle, image_url, link_url, display_order
  from public.banners
  where status = 'published' and image_url is not null
    and (starts_at is null or starts_at <= now())
    and (ends_at is null or ends_at > now());
revoke all on public.public_banners from anon, authenticated, public;
grant select on public.public_banners to anon, authenticated;

-- every change is recorded like the other catalogue tables
create trigger banners_audit after insert or update or delete on public.banners for each row execute function public.audit_row();
