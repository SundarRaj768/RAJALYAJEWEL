/**
 * Connects the site to the data layer: shows the last catalogue this browser
 * saw (or the bundled snapshot) at once, then loads the live catalogue with
 * retries and swaps it in. If the network fails, the last-known catalogue stays.
 */
import { bannerTarget } from '../domain/banners';
import { getBackend } from '../api';
import type { PublicCatalogue, PublicProduct } from '../api/types';
import { applyTheme, DEFAULT_THEME, sanitizeTheme } from '../theme/presets';
import type { Category, DesignStyle, Occasion, Product, SiteBanner, Slot } from '../types';
import { useSiteSettings } from '../state/siteSettings';
import { safeStorage } from '../utils/format';
import { setCatalogue } from './catalog';
import { setStudio } from '../placement/preview';
import type { PreviewLayer } from '../placement/preview';
import { usePlacements } from '../placement';

const CACHE_KEY = 'ai-catalogue-v2';
const STYLES: DesignStyle[] = ['temple', 'kundan', 'diamond', 'traditional', 'bridal', 'antique', 'contemporary'];
const OCCASIONS: Occasion[] = ['daily', 'office', 'festive', 'party', 'wedding'];

function slotsFor(category: string): Slot[] {
  switch (category) {
    case 'necklaces': case 'pendants': case 'chains': return ['necklace'];
    case 'earrings': return ['earrings'];
    case 'bangles': return ['bangleLeft', 'bangleRight'];
    case 'rings': return ['ring'];
    case 'bracelets': return ['bracelet'];
    case 'bridal': return ['necklace', 'earrings'];
    default: return [];
  }
}

// site product id (legacy id or slug) <-> database uuid, for customer wishlists and looks
const toUuid = new Map<string, string>();
const toSite = new Map<string, string>();
export const uuidOf = (siteId: string) => toUuid.get(siteId);
export const siteIdOf = (uuid: string) => toSite.get(uuid);
let markIdsReady: () => void = () => {};
/** Resolves once product ids are known (from the cache or the live catalogue). */
export const idsReady = new Promise<void>((r) => (markIdsReady = r));

/** Public catalogue → the Product shape the showroom and studio use. */
export function toSiteCatalogue(c: PublicCatalogue): { categories: Category[]; products: Product[]; banners: SiteBanner[] } {
  const keyOf = (p: PublicProduct) => p.legacy_id ?? p.slug;
  toUuid.clear();
  toSite.clear();
  for (const p of c.products) {
    toUuid.set(keyOf(p), p.id);
    toSite.set(p.id, keyOf(p));
  }
  markIdsReady();
  const key = new Map(c.products.map((p) => [p.id, keyOf(p)]));
  const collectionOf = (id: string) => c.collections.find((col) => col.slug !== 'new-arrivals' && col.product_ids.includes(id))?.name;
  const products: Product[] = c.products.map((p) => {
    const img = (kind: string) => p.images.find((x) => x.kind === kind)?.url;
    const main = img('main') ?? p.images[0]?.url ?? 'images/fallback-product.webp';
    const price = p.effective_price_minor / 100;
    const regular = p.price_minor / 100;
    const original = p.effective_price_minor < p.price_minor ? regular : p.mrp_minor && p.mrp_minor > p.price_minor ? p.mrp_minor / 100 : null;
    const [metal, stone] = p.colour.split(' · ');
    return {
      id: keyOf(p),
      name: p.name,
      category: p.category_slug,
      description: p.description,
      price,
      currency: 'INR',
      // every photo of the piece, the main one first (not the small thumbnail or the try-on cut-out)
      images: [main, ...[...p.images].sort((a, b) => a.display_order - b.display_order).filter((x) => x.url !== main && x.kind !== 'thumb' && x.kind !== 'cutout').map((x) => x.url)],
      cutout: img('cutout') ?? main,
      thumb: img('thumb') ?? main,
      stock: p.stock_status,
      featured: p.is_featured,
      newArrival: p.is_new_arrival,
      modelImage: p.model_look ? `images/looks/${p.model_look}.webp` : null,
      model3d: null,
      metal: metal ?? '',
      stone: stone ?? p.stone_type,
      sku: p.sku,
      collection: collectionOf(p.id) ?? p.category_name,
      material: p.material,
      colour: p.colour,
      style: (STYLES.includes(p.design_style as DesignStyle) ? p.design_style : 'traditional') as DesignStyle,
      occasion: (OCCASIONS.includes(p.occasion as Occasion) ? p.occasion : 'festive') as Occasion,
      originalPrice: original,
      stockQty: Math.max(0, p.available),
      dimensions: p.dimensions,
      care: p.care,
      plating: p.plating,
      weightGrams: p.weight_grams,
      size: p.size,
      matching: p.related_ids.map((id) => key.get(id)).filter((x): x is string => !!x),
      slots: slotsFor(p.category_slug),
      overlay: p.model_look ? `images/looks/${p.model_look}.webp` : null,
      poses: p.model_look ? [p.model_look] : [],
      look: p.model_look ?? '',
      box: p.model_box ?? { x: 0, y: 0, w: 0, h: 0 },
    } as Product;
  });
  const used = new Set(products.map((p) => p.category));
  // Part B: the owner's published showroom order and hidden categories
  const order = c.showroom?.category_order ?? [];
  const hidden = new Set(c.showroom?.hidden ?? []);
  const rank = (slug: string) => (order.includes(slug) ? order.indexOf(slug) : order.length + 1);
  const categories: Category[] = [...c.categories]
    .sort((a, b) => rank(a.slug) - rank(b.slug))
    .filter((cat) => used.has(cat.slug) && !hidden.has(cat.slug))
    .map((cat) => ({ id: cat.slug, name: cat.slug === 'bridal' ? 'Bridal Collections' : cat.name, tagline: cat.description, image: cat.image_url }));
  if (products.some((p) => p.newArrival)) categories.push({ id: 'new-arrivals', name: 'New Arrivals', tagline: 'Fresh from the atelier' });
  // banners whose piece or category is no longer on the website lose their link, not the picture
  const shown = new Set(products.map((p) => p.id));
  const banners: SiteBanner[] = (c.banners ?? []).map((b) => {
    const t = bannerTarget(b.link_url);
    const ok = t && (t.kind === 'product' ? shown.has(t.id) : used.has(t.id));
    return { id: b.id, title: b.title, subtitle: b.subtitle, image: b.image_url, link: ok ? t : null };
  });
  return { categories, products, banners };
}

/** Part B: published placements → preview-model layers keyed by the site's product id. */
export function studioLayers(c: PublicCatalogue): Record<string, PreviewLayer[]> | null {
  if (!c.studio) return null;
  const out: Record<string, PreviewLayer[]> = {};
  for (const p of c.studio.placements) {
    const id = p.legacy_id ?? p.product_slug;
    (out[id] ??= []).push({ slot: p.slot, src: p.src, x: p.x, y: p.y, w: p.w, h: p.h, z: p.z, rotation: p.rotation, opacity: p.opacity, flipX: p.flip_x });
  }
  return out;
}

function apply(c: PublicCatalogue) {
  // the studio model first: the catalogue's listeners read it when they re-render
  setStudio(c.studio?.pose ?? null, studioLayers(c));
  usePlacements.getState().refreshPreview();
  setCatalogue(toSiteCatalogue(c));
  applyTheme(sanitizeTheme(c.settings.theme));
  const st = useSiteSettings.getState();
  st.set({
    name: c.settings.business_name || st.name,
    tagline: c.settings.tagline || st.tagline,
    content: c.content ?? {},
    introEnabled: c.settings.intro_enabled !== false,
    showStockCount: c.settings.show_stock_count !== false,
  });
}

/** Synchronous: last-known catalogue and theme before the first paint. */
export function bootCatalogue() {
  const raw = safeStorage('local')?.getItem(CACHE_KEY);
  if (raw) {
    try {
      const c = JSON.parse(raw) as PublicCatalogue;
      if (Array.isArray(c.products)) return apply(c);
    } catch {
      /* ignore a broken cache */
    }
  }
  applyTheme(DEFAULT_THEME);
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Loads the live catalogue (3 tries with back-off). Keeps the last-known one if all fail. */
export async function refreshCatalogue(): Promise<'live' | 'cached'> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const backend = await getBackend();
      const c = await backend.loadCatalogue();
      if (!c.products.length && attempt < 2) throw new Error('empty catalogue');
      apply(c);
      try {
        safeStorage('local')?.setItem(CACHE_KEY, JSON.stringify(c));
      } catch {
        /* storage full: fine, we still have it in memory */
      }
      return 'live';
    } catch (e) {
      if (attempt === 2) console.warn('[catalogue] using the last-known catalogue:', (e as Error).message);
      else await wait(600 * 2 ** attempt);
    }
  }
  return 'cached';
}

/** Demo mode: another tab (the admin) changed the data → reload the catalogue here. */
export function watchDemoChanges() {
  const onStorage = (e: StorageEvent) => {
    if (e.key === 'ai-demo-db-v1') void refreshCatalogue();
  };
  window.addEventListener('storage', onStorage);
  return () => window.removeEventListener('storage', onStorage);
}
