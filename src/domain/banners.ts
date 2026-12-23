/** Shop banners: the same rules in the admin, the demo and the database. */
import type { BannerInput } from '../api/types';

export const BANNER_LINK = /^#\/(product|shop)\/[a-z0-9][a-z0-9-]{0,80}$/;
export const BANNER_IMAGE = /^(https:\/\/[^\s"<>]+|images\/[A-Za-z0-9/_.-]+)$/;

export type BannerErrors = Partial<Record<'title' | 'subtitle' | 'image_url' | 'link_url' | 'ends_at', string>>;

/** `demo`: the browser-only demo keeps uploads as data: links */
export function validateBanner(b: BannerInput, demo = false): BannerErrors | null {
  const e: BannerErrors = {};
  if (!b.title.trim()) e.title = 'Enter a title, e.g. "New: Teardrop Emerald Set"';
  else if (b.title.trim().length > 120) e.title = 'Keep the title under 120 characters';
  if (b.subtitle.trim().length > 240) e.subtitle = 'Keep this under 240 characters';
  if (b.image_url && !BANNER_IMAGE.test(b.image_url) && !(demo && b.image_url.startsWith('data:image/'))) e.image_url = 'Upload the photo again';
  if (b.status === 'published' && !b.image_url) e.image_url = 'Add a photo before showing the banner';
  if (b.link_url && !BANNER_LINK.test(b.link_url)) e.link_url = 'Pick a piece or a category';
  if (b.starts_at && b.ends_at && new Date(b.ends_at) <= new Date(b.starts_at)) e.ends_at = 'The end date must be after the start date';
  return Object.keys(e).length ? e : null;
}

/** Where a banner leads, read from its link. */
export function bannerTarget(link: string | null): { kind: 'product' | 'shop'; id: string } | null {
  const m = link?.match(/^#\/(product|shop)\/(.+)$/);
  return m ? { kind: m[1] as 'product' | 'shop', id: m[2] } : null;
}

/** Live now, waiting for its start date, past its end date, or hidden. */
export function bannerState(b: Pick<BannerInput, 'status' | 'starts_at' | 'ends_at' | 'image_url'>, now = new Date()): 'live' | 'scheduled' | 'ended' | 'draft' {
  if (b.status !== 'published' || !b.image_url) return 'draft';
  if (b.starts_at && new Date(b.starts_at) > now) return 'scheduled';
  if (b.ends_at && new Date(b.ends_at) <= now) return 'ended';
  return 'live';
}
