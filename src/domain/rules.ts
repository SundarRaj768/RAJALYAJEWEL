/**
 * Business rules shared by the admin screens and the demo data store.
 * The database enforces the same rules (supabase/migrations); these give
 * instant feedback in forms and keep demo mode honest.
 */

export type Role = 'owner' | 'product_manager' | 'inventory_manager' | 'viewer';
export type ProductStatus = 'draft' | 'active' | 'inactive' | 'archived';
export type StockTxnType = 'opening' | 'received' | 'adjustment' | 'damaged' | 'reserved' | 'released' | 'returned' | 'sold';

export const ROLE_LABEL: Record<Role, string> = {
  owner: 'Owner',
  product_manager: 'Product manager',
  inventory_manager: 'Inventory manager',
  viewer: 'Viewer',
};

export type Capability =
  | 'catalogue.read'
  | 'catalogue.write'
  | 'catalogue.delete'
  | 'cost.read'
  | 'cost.write'
  | 'stock.adjust'
  | 'users.manage'
  | 'settings.write'
  | 'audit.read'
  | 'orders.read'
  | 'orders.manage'
  /** marking an order paid after checking the bank / UPI account: the owner only */
  | 'payments.confirm'
  | 'reviews.moderate';

const MATRIX: Record<Role, Capability[]> = {
  owner: ['catalogue.read', 'catalogue.write', 'catalogue.delete', 'cost.read', 'cost.write', 'stock.adjust', 'users.manage', 'settings.write', 'audit.read', 'orders.read', 'orders.manage', 'payments.confirm', 'reviews.moderate'],
  product_manager: ['catalogue.read', 'catalogue.write', 'cost.read', 'cost.write', 'reviews.moderate'],
  // orders hold customers' addresses: only the people who pack and ship them (and read-only viewers) see them
  inventory_manager: ['catalogue.read', 'stock.adjust', 'orders.read', 'orders.manage'],
  viewer: ['catalogue.read', 'orders.read'],
};

export const can = (role: Role | null | undefined, cap: Capability) => !!role && MATRIX[role].includes(cap);

// ---------------------------------------------------------------- money
/** Rupees (as typed in a form) to paise. Rejects fractions of a paisa and negatives. */
export function toMinor(rupees: number | string): number {
  const n = typeof rupees === 'string' ? Number(rupees.replace(/[,\s₹]/g, '')) : rupees;
  if (!Number.isFinite(n) || n < 0) throw new RangeError('Enter an amount of 0 or more');
  const minor = Math.round(n * 100);
  if (Math.abs(minor - n * 100) > 1e-6) throw new RangeError('Use at most two decimal places');
  return minor;
}
export const fromMinor = (minor: number) => minor / 100;

/** Discount from MRP, in percent with two decimals (same formula as the database column). */
export function discountPercent(priceMinor: number, mrpMinor: number | null | undefined): number {
  if (!mrpMinor || mrpMinor <= 0 || mrpMinor <= priceMinor) return 0;
  return Math.round(((mrpMinor - priceMinor) * 10000) / mrpMinor) / 100;
}
/** Price after a discount percentage, rounded to the rupee. */
export function priceFromDiscount(mrpMinor: number, percent: number): number {
  if (percent < 0 || percent >= 100) throw new RangeError('Discount must be between 0 and 99.99%');
  return Math.round((mrpMinor * (100 - percent)) / 100 / 100) * 100;
}

export function promoActive(p: { promo_price_minor: number | null; promo_starts_at: string | null; promo_ends_at: string | null }, now = new Date()) {
  if (p.promo_price_minor == null || !p.promo_starts_at || !p.promo_ends_at) return false;
  return now >= new Date(p.promo_starts_at) && now <= new Date(p.promo_ends_at);
}

// ---------------------------------------------------------------- identifiers
export const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const SKU_RE = /^[A-Z0-9][A-Z0-9-]{2,39}$/;

/** SKU start for a category (same as the database's sku_prefix): NECK, EAR, BANG … */
const SKU_PREFIX: Record<string, string> = {
  necklaces: 'NECK', earrings: 'EAR', bangles: 'BANG', rings: 'RING', bracelets: 'BRAC', bridal: 'BRID',
  anklets: 'ANKL', pendants: 'PEND', chains: 'CHAIN',
};
export const skuPrefix = (slug: string) => SKU_PREFIX[slug] ?? (slug.replace(/[^a-zA-Z0-9]/g, '').slice(0, 4).toUpperCase() || 'ITEM');
/** The next SKU for a category, after every SKU already used (removed products included). */
export function nextSkuFor(slug: string, used: string[]) {
  const pre = skuPrefix(slug);
  const re = new RegExp(`^${pre}-(\\d+)$`);
  const n = Math.max(0, ...used.map((s) => Number(re.exec(s)?.[1] ?? 0))) + 1;
  return `${pre}-${String(n).padStart(3, '0')}`;
}
export const slugify = (s: string) =>
  s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);

// ---------------------------------------------------------------- products
export interface ProductInput {
  name: string;
  sku: string;
  slug: string;
  category_id: string;
  description: string;
  material: string;
  plating: string;
  colour: string;
  stone_type: string;
  design_style: string;
  occasion: string;
  weight_grams: number | null;
  dimensions: string;
  size: string;
  care: string;
  price_minor: number;
  mrp_minor: number | null;
  promo_price_minor: number | null;
  promo_starts_at: string | null;
  promo_ends_at: string | null;
  tax_rate_bp: number;
  purchase_cost_minor: number | null;
  low_stock_threshold: number;
  made_to_order: boolean;
  video_url: string | null;
  is_featured: boolean;
  is_new_arrival: boolean;
  is_bestseller: boolean;
  status: ProductStatus;
  collection_ids: string[];
  images: { url: string; kind: 'main' | 'thumb' | 'detail' | 'cutout' | 'gallery'; alt: string }[];
}

export const DESIGN_STYLES = ['temple', 'kundan', 'diamond', 'traditional', 'bridal', 'antique', 'contemporary'] as const;
export const OCCASIONS = ['daily', 'office', 'festive', 'party', 'wedding'] as const;

export type FieldErrors = Partial<Record<keyof ProductInput | 'form', string>>;

const UNSAFE = /<\s*(script|iframe|object|embed|style|link)|javascript:/i;

export function validateProduct(p: ProductInput): FieldErrors {
  const e: FieldErrors = {};
  if (!p.name.trim()) e.name = 'Enter a product name';
  else if (p.name.length > 120) e.name = 'Keep the name under 120 characters';
  // an empty SKU is made from the category when the product is saved
  if (p.sku && !SKU_RE.test(p.sku)) e.sku = 'Use 3–40 capital letters, numbers or dashes (e.g. AI-NK-0301)';
  if (!SLUG_RE.test(p.slug)) e.slug = 'Use lowercase words joined by dashes';
  if (!p.category_id) e.category_id = 'Choose a category';
  if (p.description.length > 4000) e.description = 'Keep the description under 4000 characters';
  for (const k of ['description', 'material', 'care', 'dimensions'] as const) if (UNSAFE.test(p[k])) e[k] = 'Remove HTML or script code';
  if (!Number.isInteger(p.price_minor) || p.price_minor < 0) e.price_minor = 'Enter a selling price of 0 or more';
  if (p.mrp_minor != null && p.mrp_minor < p.price_minor) e.mrp_minor = 'MRP must be at least the selling price';
  if (p.promo_price_minor != null) {
    if (p.promo_price_minor < 0) e.promo_price_minor = 'Enter 0 or more';
    else if (p.promo_price_minor > p.price_minor) e.promo_price_minor = 'Promotional price must not be above the selling price';
    if (!p.promo_starts_at || !p.promo_ends_at) e.promo_ends_at = 'Set a start and end date for the promotion';
    else if (new Date(p.promo_ends_at) <= new Date(p.promo_starts_at)) e.promo_ends_at = 'The promotion must end after it starts';
  }
  if (!Number.isInteger(p.tax_rate_bp) || p.tax_rate_bp < 0 || p.tax_rate_bp > 10000) e.tax_rate_bp = 'Tax rate must be between 0 and 100%';
  if (p.purchase_cost_minor != null && (!Number.isInteger(p.purchase_cost_minor) || p.purchase_cost_minor < 0)) e.purchase_cost_minor = 'Enter a cost of 0 or more';
  if (!Number.isInteger(p.low_stock_threshold) || p.low_stock_threshold < 0) e.low_stock_threshold = 'Enter 0 or more';
  if (p.weight_grams != null && (!(p.weight_grams >= 0) || p.weight_grams > 100000)) e.weight_grams = 'Enter a weight in grams';
  if (p.video_url && !/^https:\/\/[^\s<>"]+$/.test(p.video_url)) e.video_url = 'Use a full https:// link';
  if (!(DESIGN_STYLES as readonly string[]).includes(p.design_style)) e.design_style = 'Choose a style';
  if (!(OCCASIONS as readonly string[]).includes(p.occasion)) e.occasion = 'Choose an occasion';
  if (p.status === 'active' && !p.images.some((i) => i.kind === 'main')) e.images = 'Add a main photo before publishing';
  return e;
}

// ---------------------------------------------------------------- stock
export interface StockLevels {
  on_hand: number;
  reserved: number;
  damaged: number;
}
export class StockError extends Error {}

/** Applies one stock movement (same meaning as public.adjust_stock in the database). */
export function applyStock(s: StockLevels, type: StockTxnType, quantity: number, reason = ''): StockLevels & { signed: number } {
  if (!Number.isInteger(quantity) || quantity === 0) throw new StockError('Quantity must be a whole number other than zero');
  if (type !== 'adjustment' && quantity < 0) throw new StockError(`Quantity must be positive for ${type}`);
  if ((type === 'adjustment' || type === 'damaged') && reason.trim().length < 3) throw new StockError(`A reason is required for ${type} entries`);
  let on = s.on_hand, res = s.reserved, dmg = s.damaged, signed = quantity;
  switch (type) {
    case 'opening': case 'received': case 'returned': case 'adjustment': on += quantity; break;
    case 'damaged': on -= quantity; dmg += quantity; signed = -quantity; break;
    case 'reserved': res += quantity; break;
    case 'released': res -= quantity; signed = -quantity; break;
    // a shipped order: the reserved pieces leave the shop
    case 'sold': on -= quantity; res -= quantity; signed = -quantity; break;
  }
  if (on < 0 || res < 0 || res > on) throw new StockError(`Not enough stock: ${s.on_hand} on hand, ${s.reserved} reserved`);
  return { on_hand: on, reserved: res, damaged: dmg, signed };
}

export type StockStatus = 'in_stock' | 'low_stock' | 'made_to_order' | 'out_of_stock';
export function stockStatus(available: number, threshold: number, madeToOrder: boolean): StockStatus {
  if (available <= 0) return madeToOrder ? 'made_to_order' : 'out_of_stock';
  if (available <= threshold) return 'low_stock';
  return 'in_stock';
}
