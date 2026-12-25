/**
 * Demo backend: a small database kept in this browser's localStorage, seeded
 * from the current catalogue. It applies the same rules as the real database
 * (roles, validation, no negative stock, audit log) so the admin can be tried
 * before a Supabase project is connected. Nothing here is shared with other
 * people or devices.
 */
import seedRaw from '../data/seed.json';
import previewRaw from '../placement/preview.json';
import { applyStock, can, discountPercent, nextSkuFor, promoActive, stockStatus, StockError, validateProduct } from '../domain/rules';
import type { Capability, ProductInput, ProductStatus, Role, StockTxnType } from '../domain/rules';
import { DEFAULT_THEME, sanitizeTheme } from '../theme/presets';
import { DEFAULT_CHECKOUT, quoteCart, validateCheckoutSettings, validateCoupon } from '../domain/checkout';
import type { CartItemIn, CheckoutSettings, Coupon, CouponInput } from '../domain/checkout';
import type { Invoice, InvoiceSettings } from '../domain/invoice';
import type { AdminReview, ReviewInput, ReviewState, ReviewStatus } from '../domain/reviews';
import type { SalesReport } from '../domain/reports';
import type { TryOnAssetInput, TryOnAssetRow, TryOnEvent, TryOnOverview } from '../tryon/engine/assets';
import { validateTryOnAsset } from '../tryon/engine/assets';
import { istToday } from '../domain/reports';
import { computeReport } from '../domain/reports';
import type { AdminReturn, ReturnInfo, ReturnItem, ReturnReason, ReturnRequestInput, ReturnSettings, ReturnStatus } from '../domain/returns';
import { DEFAULT_RETURN_SETTINGS, REFUND_REF_RE, refundable, validateReturnRequest, validateReturnSettings } from '../domain/returns';
import { authorName, summarise, validateReview } from '../domain/reviews';
import { DEFAULT_INVOICE_SETTINGS, buildInvoiceLines, financialYear, invoiceNumber, splitDiscount, validateInvoiceSettings } from '../domain/invoice';
import { canMove, formatOrderNumber, istYear, newToken, PAYMENT_REF_RE, validateContact } from '../domain/orders';
import type { AdminOrder, OrderStatus, OrderSummary, OrderView, PaymentOptions, PlaceOrderInput, PlaceOrderResult } from '../domain/orders';
import { demoCustomerSession, validateAddress } from './customer';
import { notificationFor, TRACKING_RE, trackingNote, trackingUrl, validateCourier } from '../domain/shipping';
import type { Courier, OrderNotification, TrackingKind } from '../domain/shipping';
import type { OrderEvent } from '../domain/orders';
import { brand as defaults } from '../config/brand';
import { ApiError } from './types';
import { bannerState, validateBanner } from '../domain/banners';
import type {
  AdminOrderRow, OrderQuery, CourierInput, MessageRow,
  AdminCategory, AdminCollection, Banner, BannerInput, AdminProduct, AuditEntry, Backend, BrandModel, BrandSettings, ContentEntry, DashboardMetrics,
  MediaAsset, MediaKind, ModelPose, Page, Placement, PlacementInput, ProductQuery, PublicCatalogue, ShowroomSettings, StaffUser, StockTxn, UploadMeta,
} from './types';

export const DEMO_DB_KEY = 'ai-demo-db-v1';
const SESSION_KEY = 'ai-demo-session';

interface Row { id: string }
interface DCategory extends Row { slug: string; name: string; description: string; icon: string | null; image_url: string | null; display_order: number; is_active: boolean; deleted_at: string | null }
interface DCollection extends Row { slug: string; name: string; description: string; image_url: string | null; display_order: number; is_published: boolean; deleted_at: string | null; product_ids: string[] }
interface DProduct extends Row, Omit<ProductInput, 'collection_ids'> {
  legacy_id: string | null;
  model_look: string | null;
  model_box: { x: number; y: number; w: number; h: number } | null;
  related: string[];
  created_at: string;
  updated_at: string;
  published_at: string | null;
  deleted_at: string | null;
}
interface DUser extends StaffUser { password: string }
interface DB {
  version: 1;
  /** shop banners (added later: older saved demos have none) */
  banners?: Banner[];
  categories: DCategory[];
  collections: DCollection[];
  products: DProduct[];
  inventory: Record<string, { on_hand: number; reserved: number; damaged: number }>;
  transactions: Omit<StockTxn, 'product_name' | 'performed_by_email'>[] & { performed_by?: string }[];
  audit: AuditEntry[];
  users: DUser[];
  brand: BrandSettings;
  // Part B (added on first load for older demo data)
  media?: (MediaAsset & { deleted_at: string | null })[];
  models?: Omit<BrandModel, 'poses'>[];
  poses?: ModelPose[];
  placements?: Placement[];
  content?: ContentEntry[];
  showroom?: ShowroomSettings;
  showStockCount?: boolean;
  // Phase 4.2
  checkout?: CheckoutSettings;
  // Phase 4.3
  orders?: DOrder[];
  orderCounters?: Record<string, number>;
  // Phase 4.4: payment screenshots (private: only staff screens read them)
  paymentProofs?: Record<string, string>;
  // Phase 4.6
  couriers?: Courier[];
  // Phase 4.7a
  coupons?: Omit<Coupon, 'used'>[];
  // Phase 4.7c
  reviews?: DReview[];
  // push notifications (devices only; the demo shop sends nothing)
  pushDevices?: { token: string; order_token: string | null; staff: boolean }[];
  // Phase 5.3
  tryonAssets?: TryOnAssetRow[];
  tryonUsage?: { day: string; product_id: string | null; mode: string; event: string; count: number }[];
  // Phase 4.7d
  returnSettings?: ReturnSettings;
  returns?: DReturn[];
  // Phase 4.7b
  invoiceSettings?: InvoiceSettings;
  invoiceCounters?: Record<string, number>;
}
interface DOrder extends AdminOrder {
  idempotency_key: string;
  notifications: (OrderNotification & { sent_by?: string | null })[];
  /** pieces held from stock, per product */
  reserved: Record<string, number>;
  /** per item (same order as items): the coupon share and the product's tax rate at the time */
  line_extras?: { discount_minor: number; tax_rate_bp: number }[];
  invoice?: Invoice;
}
interface DReturn { id: string; order_id: string; status: ReturnStatus; items: ReturnItem[]; reason: ReturnReason; details: string; staff_note: string; refund_minor: number | null; refund_reference: string | null; created_at: string; refunded_at: string | null }
interface DReview { id: string; product_id: string; user_id: string; order_id: string; rating: number; title: string; body: string; author_name: string; status: ReviewStatus; reject_reason: string; created_at: string }
type PartB = Required<Pick<DB, 'media' | 'models' | 'poses' | 'placements' | 'content' | 'showroom'>>;

const STUDIO_MODEL = 'a0000000-0000-4000-8000-000000000001';
const STUDIO_POSE = 'a0000000-0000-4000-8000-000000000002';
const CONTENT_KEYS: [string, string][] = [
  ['announcement', 'Announcement bar'], ['story.title', 'Our Story heading'], ['story.body', 'Our Story text'],
  ['contact.address', 'Store address'], ['contact.phone', 'Phone'], ['contact.email', 'Email'], ['contact.hours', 'Opening hours'],
  ['contact.whatsapp', 'WhatsApp number'],
];
/** Demo uploads live inside this browser's storage, so keep them small. */
const DEMO_MEDIA_BUDGET = 3_000_000;

/** Part B demo data: the studio model, its clean pose and the placements the site already shows (same as supabase/seed_studio.sql). */
function partB(db: DB): DB & PartB {
  if (db.media && db.models && db.poses && db.placements && db.content && db.showroom) return db as DB & PartB;
  const t = now();
  const pv = previewRaw as { image: string; medium: string; thumb: string; width: number; height: number; layers: Record<string, { slot: Placement['slot']; src: string; x: number; y: number; w: number; h: number; z: number }[]> };
  const byLegacy = new Map(db.products.map((p) => [p.legacy_id, p.id]));
  const srcs = [...new Set(Object.values(pv.layers).flat().map((l) => l.src))];
  db.media ??= [pv.image, ...srcs].map((url, i) => ({ id: uid(), url, name: url.split('/').pop() ?? url, kind: (i === 0 ? 'model' : 'jewellery') as MediaKind, alt: '', width: null, height: null, bytes: null, created_at: t, deleted_at: null }));
  db.models ??= [{ id: STUDIO_MODEL, name: 'Studio model', description: 'Base photo with her own jewellery removed; real jewellery cut-outs are placed on it.', is_active: true, is_default: true, usage_permission_confirmed: false }];
  db.poses ??= [{ id: STUDIO_POSE, model_id: STUDIO_MODEL, slug: 'front', label: 'Front, half body', kind: 'clean', image_url: pv.image, medium_url: pv.medium, thumb_url: pv.thumb, width: pv.width, height: pv.height, status: 'draft' }];
  db.placements ??= Object.entries(pv.layers).flatMap(([legacy, ls]) =>
    byLegacy.has(legacy)
      ? ls.map((l, i) => ({
          id: uid(), product_id: byLegacy.get(legacy)!, pose_id: STUDIO_POSE, slot: l.slot,
          side: (l.slot === 'earrings' && ls.filter((x) => x.slot === 'earrings').length > 1 ? (i === 0 ? 'left' : 'right') : null) as Placement['side'],
          src: l.src, x: l.x, y: l.y, w: l.w, h: l.h, rotation: 0, opacity: 1, z: l.z, flip_x: false, status: 'published' as const, version: 1, updated_at: t,
        }))
      : [],
  );
  db.content ??= CONTENT_KEYS.map(([key, title]) => ({ key, title, body: '', status: 'draft' as const, updated_at: t }));
  db.showroom ??= { config: { category_order: [], hidden: [] }, intro_enabled: true, intro_duration_ms: 4200 };
  return db as DB & PartB;
}
const UNSAFE_TEXT = /<\s*(script|iframe|object|embed|style|link)|javascript:/i;
const readAsDataURL = (b: Blob) =>
  new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(new ApiError('Could not read the file', 'invalid'));
    r.readAsDataURL(b);
  });

/** Demo staff accounts (demo mode only; shown on the sign-in page). */
export const DEMO_ACCOUNTS: { email: string; password: string; role: Role; full_name: string }[] = [
  { email: 'owner@demo.aurum', password: 'Owner#2026', role: 'owner', full_name: 'Demo Owner' },
  { email: 'products@demo.aurum', password: 'Products#2026', role: 'product_manager', full_name: 'Demo Product Manager' },
  { email: 'stock@demo.aurum', password: 'Stock#2026', role: 'inventory_manager', full_name: 'Demo Inventory Manager' },
  { email: 'viewer@demo.aurum', password: 'Viewer#2026', role: 'viewer', full_name: 'Demo Viewer' },
];

type Seed = typeof seedRaw;
const now = () => new Date().toISOString();
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}`);
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

function seedDb(): DB {
  const s = seedRaw as Seed;
  const t = now();
  const db: DB = {
    version: 1,
    categories: s.categories.map((c) => ({ ...c, deleted_at: null })),
    collections: s.collections.map((c) => ({ ...c, deleted_at: null })),
    products: s.products.map((p) => ({
      id: p.id, legacy_id: p.legacy_id, name: p.name, sku: p.sku, slug: p.slug, category_id: p.category_id,
      description: p.description, material: p.material, plating: p.plating, colour: p.colour, stone_type: p.stone_type,
      design_style: p.design_style, occasion: p.occasion, weight_grams: null, dimensions: p.dimensions, size: '', care: p.care,
      price_minor: p.price_minor, mrp_minor: p.mrp_minor, promo_price_minor: null, promo_starts_at: null, promo_ends_at: null,
      tax_rate_bp: p.tax_rate_bp, purchase_cost_minor: null, low_stock_threshold: p.low_stock_threshold, made_to_order: p.made_to_order,
      video_url: null, is_featured: p.is_featured, is_new_arrival: p.is_new_arrival, is_bestseller: p.is_bestseller,
      status: p.status as ProductStatus, images: p.images as ProductInput['images'], model_look: p.model_look,
      model_box: p.model_box, related: p.related, created_at: t, updated_at: t, published_at: t, deleted_at: null,
    })),
    inventory: Object.fromEntries(s.products.map((p) => [p.id, { on_hand: p.stock, reserved: 0, damaged: 0 }])),
    transactions: s.products.filter((p) => p.stock > 0).map((p) => ({
      id: uid(), product_id: p.id, txn_type: 'opening' as StockTxnType, quantity: p.stock, on_hand_after: p.stock, reserved_after: 0, reason: 'Opening stock (demo)', created_at: t,
    })),
    audit: [],
    users: DEMO_ACCOUNTS.map((a, i) => ({ id: `demo-user-${i + 1}`, email: a.email, full_name: a.full_name, role: a.role, is_active: true, password: a.password })),
    brand: { business_name: defaults.name, tagline: defaults.tagline, theme: DEFAULT_THEME },
  };
  return db;
}

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
let memory: DB | null = null;
function load(): DB {
  const s = storage();
  if (s) {
    try {
      const raw = s.getItem(DEMO_DB_KEY);
      if (raw) {
        const db = JSON.parse(raw) as DB;
        if (db && db.version === 1 && Array.isArray(db.products)) return db;
      }
    } catch {
      /* corrupt data: start again from the seed */
    }
  }
  if (memory) return memory;
  // first visit: keep the seeded data in storage so every tab (site, checkout, admin) sees the same demo data
  const db = seedDb();
  save(db);
  return db;
}
function save(db: DB) {
  memory = db;
  try {
    storage()?.setItem(DEMO_DB_KEY, JSON.stringify(db));
  } catch {
    /* storage full or blocked: keep in memory */
  }
}
export function resetDemoData() {
  memory = null;
  storage()?.removeItem(DEMO_DB_KEY);
}

const delay = <T,>(v: T) => new Promise<T>((r) => setTimeout(() => r(v), 60));

export class DemoBackend implements Backend {
  readonly mode = 'demo' as const;
  private listeners = new Set<(u: StaffUser | null) => void>();

  // ---------------------------------------------------------------- helpers
  private me(db: DB): DUser | null {
    let id: string | null = null;
    try {
      id = sessionStorage.getItem(SESSION_KEY);
    } catch {
      id = null;
    }
    const u = db.users.find((x) => x.id === id);
    return u && u.is_active ? u : null;
  }
  private require(db: DB, cap: Capability): DUser {
    const u = this.me(db);
    if (!u) throw new ApiError('Please sign in again', 'auth');
    if (!can(u.role, cap)) throw new ApiError('Your role does not allow this', 'forbidden');
    return u;
  }
  private audit(db: DB, actor: DUser | null, action: string, entity: string, entityId: string | null, oldValue: unknown, newValue: unknown) {
    db.audit.unshift({ id: uid(), actor_email: actor?.email ?? null, action, entity, entity_id: entityId, old_value: oldValue ?? null, new_value: newValue ?? null, created_at: now() });
    if (db.audit.length > 2000) db.audit.length = 2000;
  }
  private publicUser(u: DUser): StaffUser {
    return { id: u.id, email: u.email, full_name: u.full_name, role: u.role, is_active: u.is_active };
  }
  private adminProduct(db: DB, p: DProduct, withCost: boolean): AdminProduct {
    const inv = db.inventory[p.id] ?? { on_hand: 0, reserved: 0, damaged: 0 };
    const cat = db.categories.find((c) => c.id === p.category_id);
    return {
      ...clone(p),
      purchase_cost_minor: withCost ? p.purchase_cost_minor : null,
      collection_ids: db.collections.filter((c) => c.product_ids.includes(p.id)).map((c) => c.id),
      category_name: cat?.name ?? '—',
      discount_percent: discountPercent(p.price_minor, p.mrp_minor),
      on_hand: inv.on_hand, reserved: inv.reserved, damaged: inv.damaged, available: inv.on_hand - inv.reserved,
      has_model_preview: !!p.model_look,
    };
  }
  private live(db: DB) {
    return db.products.filter((p) => !p.deleted_at);
  }

  // ---------------------------------------------------------------- public
  async loadCatalogue(): Promise<PublicCatalogue> {
    const db = load();
    const b = partB(db);
    const cats = db.categories.filter((c) => c.is_active && !c.deleted_at);
    const catById = new Map(cats.map((c) => [c.id, c]));
    const visible = this.live(db).filter((p) => p.status === 'active' && catById.has(p.category_id));
    const ids = new Set(visible.map((p) => p.id));
    return delay({
      categories: cats.sort((a, b) => a.display_order - b.display_order).map(({ id, slug, name, description, icon, image_url, display_order }) => ({ id, slug, name, description, icon, image_url, display_order })),
      collections: db.collections.filter((c) => c.is_published && !c.deleted_at).map(({ id, slug, name, description, image_url, display_order, product_ids }) => ({ id, slug, name, description, image_url, display_order, product_ids: product_ids.filter((i) => ids.has(i)) })),
      products: visible.map((p) => {
        const inv = db.inventory[p.id] ?? { on_hand: 0, reserved: 0, damaged: 0 };
        const available = inv.on_hand - inv.reserved;
        const cat = catById.get(p.category_id)!;
        return {
          id: p.id, legacy_id: p.legacy_id, sku: p.sku, slug: p.slug, name: p.name, category_slug: cat.slug, category_name: cat.name,
          description: p.description, material: p.material, plating: p.plating, colour: p.colour, stone_type: p.stone_type,
          design_style: p.design_style, occasion: p.occasion, weight_grams: p.weight_grams, dimensions: p.dimensions, size: p.size, care: p.care,
          price_minor: p.price_minor, mrp_minor: p.mrp_minor, effective_price_minor: promoActive(p) ? p.promo_price_minor! : p.price_minor,
          discount_percent: discountPercent(p.price_minor, p.mrp_minor), tax_rate_bp: p.tax_rate_bp, video_url: p.video_url,
          is_featured: p.is_featured, is_new_arrival: p.is_new_arrival, is_bestseller: p.is_bestseller, made_to_order: p.made_to_order,
          model_look: p.model_look, model_box: p.model_box, available,
          stock_status: stockStatus(available, p.low_stock_threshold, p.made_to_order),
          images: p.images.map((im, i) => ({ ...im, display_order: i })),
          related_ids: p.related.filter((r) => ids.has(r)),
        };
      }),
      settings: {
        business_name: db.brand.business_name, tagline: db.brand.tagline, logo_url: null, theme: sanitizeTheme(db.brand.theme),
        contact: {}, social: {}, intro_enabled: b.showroom.intro_enabled, intro_duration_ms: b.showroom.intro_duration_ms,
        show_stock_count: db.showStockCount !== false,
      },
      studio: (() => {
        const model = b.models.find((m) => m.is_default && m.is_active && m.usage_permission_confirmed);
        const pose = model && b.poses.find((p) => p.model_id === model.id && p.kind === 'clean' && p.status === 'published' && p.image_url);
        if (!pose) return null;
        return {
          pose: { image_url: pose.image_url!, medium_url: pose.medium_url, thumb_url: pose.thumb_url, width: pose.width, height: pose.height, face: pose.face ? { h: pose.face.w, ...pose.face } : null },
          placements: b.placements
            .filter((pl) => pl.pose_id === pose.id && pl.status === 'published' && pl.src && ids.has(pl.product_id))
            .map((pl) => {
              const prod = visible.find((x) => x.id === pl.product_id)!;
              return { product_id: pl.product_id, legacy_id: prod.legacy_id, product_slug: prod.slug, slot: pl.slot, side: pl.side, src: pl.src, x: pl.x, y: pl.y, w: pl.w, h: pl.h, rotation: pl.rotation, opacity: pl.opacity, z: pl.z, flip_x: pl.flip_x };
            }),
        };
      })(),
      content: Object.fromEntries(b.content.filter((c) => c.status === 'published' && c.body).map((c) => [c.key, c.body])),
      showroom: b.showroom.config,
      banners: (db.banners ?? [])
        .filter((x) => bannerState(x) === 'live')
        .sort((x, y) => x.display_order - y.display_order)
        .map(({ id, title, subtitle, image_url, link_url, display_order }) => ({ id, title, subtitle, image_url: image_url!, link_url, display_order })),
      fetchedAt: now(),
    });
  }

  // ---------------------------------------------------------------- auth
  async signIn(email: string, password: string) {
    const db = load();
    const u = db.users.find((x) => x.email.toLowerCase() === email.trim().toLowerCase());
    if (!u || u.password !== password) throw new ApiError('Email or password is incorrect', 'auth');
    if (!u.is_active) throw new ApiError('This account is switched off. Ask the owner.', 'auth');
    sessionStorage.setItem(SESSION_KEY, u.id);
    this.listeners.forEach((l) => l(this.publicUser(u)));
    return delay(this.publicUser(u));
  }
  async signOut() {
    sessionStorage.removeItem(SESSION_KEY);
    this.listeners.forEach((l) => l(null));
  }
  async currentUser() {
    const u = this.me(load());
    return u ? this.publicUser(u) : null;
  }
  async requestPasswordReset(email: string) {
    if (!/^\S+@\S+\.\S+$/.test(email)) throw new ApiError('Enter a valid email', 'invalid');
    await delay(null); // demo: no email is sent
  }
  async updatePassword(password: string) {
    const db = load();
    const u = this.me(db);
    if (!u) throw new ApiError('Sign in first', 'auth');
    if (password.length < 10) throw new ApiError('Use at least 10 characters', 'invalid');
    u.password = password;
    this.audit(db, u, 'user.password_change', 'profiles', u.id, null, null);
    save(db);
    await delay(null);
  }

  onAuthChange(cb: (u: StaffUser | null) => void) {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  // ---------------------------------------------------------------- dashboard
  async dashboard(): Promise<DashboardMetrics> {
    const db = load();
    this.require(db, 'catalogue.read');
    const ps = this.live(db);
    const avail = (p: DProduct) => (db.inventory[p.id]?.on_hand ?? 0) - (db.inventory[p.id]?.reserved ?? 0);
    const sellable = ps.filter((p) => p.status === 'active');
    return delay({
      totalProducts: ps.length,
      active: ps.filter((p) => p.status === 'active').length,
      draft: ps.filter((p) => p.status === 'draft').length,
      inactive: ps.filter((p) => p.status === 'inactive').length,
      archived: ps.filter((p) => p.status === 'archived').length,
      categories: db.categories.filter((c) => !c.deleted_at).length,
      collections: db.collections.filter((c) => !c.deleted_at).length,
      availableStock: sellable.reduce((t, p) => t + Math.max(0, avail(p)), 0),
      lowStock: sellable.filter((p) => stockStatus(avail(p), p.low_stock_threshold, p.made_to_order) === 'low_stock').length,
      outOfStock: sellable.filter((p) => stockStatus(avail(p), p.low_stock_threshold, p.made_to_order) === 'out_of_stock').length,
      featured: sellable.filter((p) => p.is_featured).length,
      missingImages: ps.filter((p) => !p.images.some((i) => i.kind === 'main')).length,
      withoutModelPreview: ps.filter((p) => !p.model_look).length,
      byCategory: db.categories.filter((c) => !c.deleted_at).map((c) => ({ name: c.name, count: ps.filter((p) => p.category_id === c.id).length })),
      recentProducts: [...ps].sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 6).map((p) => ({ id: p.id, name: p.name, status: p.status, updated_at: p.updated_at })),
      recentTransactions: await this.listTransactions(undefined, 6),
    });
  }

  // ---------------------------------------------------------------- products
  async listProducts(q: ProductQuery): Promise<Page<AdminProduct>> {
    const db = load();
    const u = this.require(db, 'catalogue.read');
    const withCost = can(u.role, 'cost.read');
    let rows = this.live(db).map((p) => this.adminProduct(db, p, withCost));
    const s = q.search?.trim().toLowerCase();
    if (s) rows = rows.filter((p) => p.name.toLowerCase().includes(s) || p.sku.toLowerCase().includes(s));
    if (q.status && q.status !== 'all') rows = rows.filter((p) => p.status === q.status);
    if (q.category_id && q.category_id !== 'all') rows = rows.filter((p) => p.category_id === q.category_id);
    if (q.stock === 'low') rows = rows.filter((p) => p.available > 0 && p.available <= p.low_stock_threshold);
    if (q.stock === 'out') rows = rows.filter((p) => p.available <= 0);
    const dir = q.dir === 'asc' ? 1 : -1;
    const key = q.sort ?? 'updated';
    rows.sort((a, b) => {
      const v = key === 'name' ? a.name.localeCompare(b.name) : key === 'price' ? a.price_minor - b.price_minor : key === 'stock' ? a.available - b.available : a.updated_at.localeCompare(b.updated_at);
      return v * dir || a.name.localeCompare(b.name);
    });
    const size = q.pageSize ?? 20, page = Math.max(1, q.page ?? 1);
    return delay({ rows: rows.slice((page - 1) * size, page * size), total: rows.length });
  }

  async getProduct(id: string) {
    const db = load();
    const u = this.require(db, 'catalogue.read');
    const p = this.live(db).find((x) => x.id === id);
    if (!p) throw new ApiError('Product not found', 'not_found');
    return delay(this.adminProduct(db, p, can(u.role, 'cost.read')));
  }

  async staffToken() {
    return null;
  }
  async nextSku(categoryId: string) {
    const db = load();
    this.require(db, 'catalogue.read');
    const slug = db.categories.find((c) => c.id === categoryId)?.slug ?? '';
    return delay(nextSkuFor(slug, db.products.map((p) => p.sku)));
  }
  async saveProduct(input: ProductInput, id?: string) {
    const db = load();
    const u = this.require(db, 'catalogue.write');
    const errors = validateProduct(input);
    if (Object.keys(errors).length) throw new ApiError('Please correct the highlighted fields', 'invalid', errors as Record<string, string>);
    if (!input.sku) {
      // left empty: made from the category, or the product keeps the SKU it has
      const had = id ? db.products.find((p) => p.id === id)?.sku : undefined;
      const slug = db.categories.find((c) => c.id === input.category_id)?.slug ?? '';
      input = { ...input, sku: had ?? nextSkuFor(slug, db.products.map((p) => p.sku)) };
    }
    if (this.live(db).some((p) => p.sku === input.sku && p.id !== id) || db.products.some((p) => p.sku === input.sku && p.id !== id)) {
      throw new ApiError('Another product already uses this SKU', 'conflict', { sku: 'This SKU is already used' });
    }
    if (db.products.some((p) => p.slug === input.slug && p.id !== id)) throw new ApiError('Another product already uses this URL slug', 'conflict', { slug: 'This slug is already used' });
    const t = now();
    const { collection_ids, purchase_cost_minor, ...fields } = input;
    let row: DProduct;
    if (id) {
      const i = db.products.findIndex((p) => p.id === id && !p.deleted_at);
      if (i < 0) throw new ApiError('Product not found', 'not_found');
      const before = db.products[i];
      row = { ...before, ...fields, purchase_cost_minor: can(u.role, 'cost.write') ? purchase_cost_minor : before.purchase_cost_minor, updated_at: t };
      if (row.status === 'active' && before.status !== 'active') row.published_at = t;
      if (row.status === 'draft' || row.status === 'archived') row.published_at = null;
      db.products[i] = row;
      const priceKeys = ['price_minor', 'mrp_minor', 'promo_price_minor', 'promo_starts_at', 'promo_ends_at', 'tax_rate_bp'] as const;
      const action = before.status !== row.status
        ? row.status === 'active' ? 'product.publish' : row.status === 'archived' ? 'product.archive' : 'product.status'
        : priceKeys.some((k) => before[k] !== row[k]) ? 'product.price_change' : 'product.update';
      this.audit(db, u, action, 'products', id, this.auditView(before), this.auditView(row));
      if (before.purchase_cost_minor !== row.purchase_cost_minor) this.audit(db, u, 'product.cost_change', 'product_costs', id, { purchase_cost_minor: before.purchase_cost_minor }, { purchase_cost_minor: row.purchase_cost_minor });
    } else {
      row = { id: uid(), legacy_id: null, ...fields, purchase_cost_minor: can(u.role, 'cost.write') ? purchase_cost_minor : null, model_look: null, model_box: null, related: [], created_at: t, updated_at: t, published_at: fields.status === 'active' ? t : null, deleted_at: null };
      db.products.push(row);
      db.inventory[row.id] = { on_hand: 0, reserved: 0, damaged: 0 };
      this.audit(db, u, 'product.create', 'products', row.id, null, this.auditView(row));
    }
    for (const c of db.collections) {
      const has = c.product_ids.includes(row.id);
      if (collection_ids.includes(c.id) && !has) c.product_ids.push(row.id);
      if (!collection_ids.includes(c.id) && has) c.product_ids = c.product_ids.filter((x) => x !== row.id);
    }
    save(db);
    return delay(this.adminProduct(db, row, can(u.role, 'cost.read')));
  }

  private auditView(p: DProduct) {
    // the cost has its own audit entry; keep it out of product entries
    const { purchase_cost_minor: _cost, ...rest } = p;
    void _cost;
    return rest;
  }

  async duplicateProduct(id: string) {
    const p = await this.getProduct(id);
    const db = load();
    let n = 2;
    const base = p.sku.replace(/-COPY\d*$/, '');
    while (db.products.some((x) => x.sku === `${base}-COPY${n}`)) n++;
    const { id: _id, legacy_id: _l, category_name: _c, discount_percent: _d, published_at: _p, updated_at: _u, created_at: _cr, on_hand: _o, reserved: _r, damaged: _dm, available: _a, has_model_preview: _h, ...input } = p;
    void [_id, _l, _c, _d, _p, _u, _cr, _o, _r, _dm, _a, _h];
    return this.saveProduct({ ...input, name: `${p.name} (copy)`, sku: `${base}-COPY${n}`.slice(0, 40), slug: `${p.slug}-copy-${n}`.slice(0, 80), status: 'draft', is_featured: false });
  }

  async getShowStockCount() {
    const db = load();
    this.require(db, 'catalogue.read');
    return delay(db.showStockCount !== false);
  }
  async setShowStockCount(show: boolean) {
    const db = load();
    const u = this.require(db, 'settings.write');
    const before = db.showStockCount !== false;
    db.showStockCount = !!show;
    this.audit(db, u, 'settings.update', 'website_settings', '1', { show_stock_count: before }, { show_stock_count: !!show });
    save(db);
    await delay(undefined);
  }
  async productOrderCount(id: string) {
    const db = load();
    this.require(db, 'catalogue.delete');
    return delay((db.orders ?? []).reduce((n, o) => n + o.items.filter((i) => i.product_id === id).length, 0));
  }
  async deleteProductPermanently(id: string) {
    const db = load();
    const u = this.require(db, 'catalogue.delete');
    const before = db.products.find((x) => x.id === id);
    if (!before) throw new ApiError('Product not found', 'not_found');
    if ((db.orders ?? []).some((o) => o.items.some((i) => i.product_id === id))) {
      throw new ApiError('This piece is part of an order, so it cannot be deleted. Archive it instead.', 'invalid');
    }
    db.products = db.products.filter((x) => x.id !== id);
    delete db.inventory[id];
    db.transactions = db.transactions.filter((t) => t.product_id !== id) as DB['transactions'];
    for (const c of db.collections) c.product_ids = c.product_ids.filter((x) => x !== id);
    db.placements = (db.placements ?? []).filter((x) => x.product_id !== id);
    db.reviews = (db.reviews ?? []).filter((x) => x.product_id !== id);
    for (const p of db.products) p.related = p.related.filter((x) => x !== id);
    this.audit(db, u, 'product.delete', 'products', id, this.auditView(before), null);
    save(db);
    await delay(undefined);
  }

  async setStatus(ids: string[], status: ProductStatus) {
    for (const id of ids) {
      const p = await this.getProduct(id);
      if (status === 'active' && !p.images.some((i) => i.kind === 'main')) throw new ApiError(`${p.name} needs a main photo before publishing`, 'invalid');
      await this.saveProduct({ ...p, status }, id);
    }
  }
  async setCategory(ids: string[], categoryId: string) {
    for (const id of ids) {
      const p = await this.getProduct(id);
      await this.saveProduct({ ...p, category_id: categoryId }, id);
    }
  }

  // ---------------------------------------------------------------- categories & collections
  async listCategories(): Promise<AdminCategory[]> {
    const db = load();
    this.require(db, 'catalogue.read');
    return delay(db.categories.filter((c) => !c.deleted_at).sort((a, b) => a.display_order - b.display_order).map((c) => ({
      id: c.id, slug: c.slug, name: c.name, description: c.description, icon: c.icon, image_url: c.image_url, display_order: c.display_order, is_active: c.is_active,
      product_count: this.live(db).filter((p) => p.category_id === c.id).length,
    })));
  }
  async saveCategory(c: Omit<AdminCategory, 'id' | 'product_count'>, id?: string) {
    const db = load();
    const u = this.require(db, 'catalogue.write');
    if (!c.name.trim()) throw new ApiError('Enter a name', 'invalid', { name: 'Enter a name' });
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(c.slug)) throw new ApiError('Use lowercase words joined by dashes', 'invalid', { slug: 'Use lowercase words joined by dashes' });
    if (db.categories.some((x) => x.slug === c.slug && x.id !== id)) throw new ApiError('Another category uses this slug', 'conflict', { slug: 'Already used' });
    if (id) {
      const i = db.categories.findIndex((x) => x.id === id);
      const before = db.categories[i];
      db.categories[i] = { ...before, ...c };
      this.audit(db, u, 'product_categories.update', 'product_categories', id, before, db.categories[i]);
    } else {
      const row = { id: uid(), ...c, deleted_at: null };
      db.categories.push(row);
      this.audit(db, u, 'product_categories.insert', 'product_categories', row.id, null, row);
    }
    save(db);
  }
  async deleteCategory(id: string) {
    const db = load();
    const u = this.require(db, 'catalogue.delete');
    if (this.live(db).some((p) => p.category_id === id)) throw new ApiError('Move its products to another category first', 'conflict');
    const c = db.categories.find((x) => x.id === id);
    if (c) {
      c.deleted_at = now();
      this.audit(db, u, 'product_categories.delete', 'product_categories', id, c, null);
    }
    save(db);
  }
  async listBanners(): Promise<Banner[]> {
    const db = load();
    this.require(db, 'catalogue.read');
    return delay([...(db.banners ?? [])].sort((a, b) => a.display_order - b.display_order));
  }
  async saveBanner(b: BannerInput, id?: string) {
    const db = load();
    const u = this.require(db, 'catalogue.write');
    const err = validateBanner(b, true);
    if (err) throw new ApiError(Object.values(err)[0], 'invalid', err);
    db.banners ??= [];
    const row = { ...b, title: b.title.trim(), subtitle: b.subtitle.trim() };
    if (id) {
      const i = db.banners.findIndex((x) => x.id === id);
      if (i < 0) throw new ApiError('This banner no longer exists', 'not_found');
      const before = db.banners[i];
      db.banners[i] = { ...before, ...row };
      this.audit(db, u, 'banners.update', 'banners', id, before, db.banners[i]);
    } else {
      const created = { id: uid(), ...row };
      db.banners.push(created);
      this.audit(db, u, 'banners.insert', 'banners', created.id, null, created);
    }
    save(db);
  }
  async deleteBanner(id: string) {
    const db = load();
    const u = this.require(db, 'catalogue.delete');
    const before = db.banners?.find((x) => x.id === id);
    db.banners = (db.banners ?? []).filter((x) => x.id !== id);
    if (before) this.audit(db, u, 'banners.delete', 'banners', id, before, null);
    save(db);
  }
  async listCollections(): Promise<AdminCollection[]> {
    const db = load();
    this.require(db, 'catalogue.read');
    return delay(db.collections.filter((c) => !c.deleted_at).sort((a, b) => a.display_order - b.display_order).map(({ deleted_at: _d, ...c }) => (void _d, clone(c))));
  }
  async saveCollection(c: Omit<AdminCollection, 'id'>, id?: string) {
    const db = load();
    const u = this.require(db, 'catalogue.write');
    if (!c.name.trim()) throw new ApiError('Enter a name', 'invalid', { name: 'Enter a name' });
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(c.slug)) throw new ApiError('Use lowercase words joined by dashes', 'invalid', { slug: 'Use lowercase words joined by dashes' });
    if (db.collections.some((x) => x.slug === c.slug && x.id !== id && !x.deleted_at)) throw new ApiError('Another collection uses this slug', 'conflict', { slug: 'Already used' });
    if (id) {
      const i = db.collections.findIndex((x) => x.id === id);
      const before = db.collections[i];
      db.collections[i] = { ...before, ...c };
      this.audit(db, u, 'collections.update', 'collections', id, before, db.collections[i]);
    } else {
      const row = { id: uid(), ...c, deleted_at: null };
      db.collections.push(row);
      this.audit(db, u, 'collections.insert', 'collections', row.id, null, row);
    }
    save(db);
  }
  async deleteCollection(id: string) {
    const db = load();
    const u = this.require(db, 'catalogue.delete');
    const c = db.collections.find((x) => x.id === id);
    if (c) {
      c.deleted_at = now();
      this.audit(db, u, 'collections.delete', 'collections', id, c, null);
    }
    save(db);
  }

  // ---------------------------------------------------------------- inventory
  async adjustStock(productId: string, type: StockTxnType, quantity: number, reason: string) {
    const db = load();
    const u = this.require(db, 'stock.adjust');
    if (!this.live(db).some((p) => p.id === productId)) throw new ApiError('Product not found', 'not_found');
    const before = db.inventory[productId] ?? { on_hand: 0, reserved: 0, damaged: 0 };
    let next;
    try {
      next = applyStock(before, type, quantity, reason);
    } catch (e) {
      throw new ApiError((e as StockError).message, 'invalid');
    }
    db.inventory[productId] = { on_hand: next.on_hand, reserved: next.reserved, damaged: next.damaged };
    db.transactions.unshift({ id: uid(), product_id: productId, txn_type: type, quantity: next.signed, on_hand_after: next.on_hand, reserved_after: next.reserved, reason, created_at: now(), performed_by: u.id } as DB['transactions'][number]);
    this.audit(db, u, `inventory.${type}`, 'inventory', productId, before, db.inventory[productId]);
    save(db);
    await delay(null);
  }
  async listTransactions(productId?: string, limit = 50): Promise<StockTxn[]> {
    const db = load();
    this.require(db, 'catalogue.read');
    return db.transactions
      .filter((t) => !productId || t.product_id === productId)
      .slice(0, limit)
      .map((t) => ({
        ...(t as StockTxn),
        product_name: db.products.find((p) => p.id === t.product_id)?.name ?? '—',
        performed_by_email: db.users.find((x) => x.id === (t as { performed_by?: string }).performed_by)?.email ?? null,
      }));
  }

  // ---------------------------------------------------------------- users
  async listUsers() {
    const db = load();
    this.require(db, 'users.manage');
    return delay(db.users.map((u) => this.publicUser(u)));
  }
  async setUserRole(userId: string, role: Role) {
    const db = load();
    const me = this.require(db, 'users.manage');
    const u = db.users.find((x) => x.id === userId);
    if (!u) throw new ApiError('User not found', 'not_found');
    if (u.role === 'owner' && role !== 'owner' && db.users.filter((x) => x.role === 'owner' && x.is_active).length <= 1) throw new ApiError('At least one owner is required', 'conflict');
    const before = u.role;
    u.role = role;
    this.audit(db, me, 'user.role_update', 'user_roles', userId, { role: before }, { role });
    save(db);
  }
  async setUserActive(userId: string, active: boolean) {
    const db = load();
    const me = this.require(db, 'users.manage');
    const u = db.users.find((x) => x.id === userId);
    if (!u) throw new ApiError('User not found', 'not_found');
    if (!active && u.role === 'owner' && db.users.filter((x) => x.role === 'owner' && x.is_active).length <= 1) throw new ApiError('At least one active owner is required', 'conflict');
    u.is_active = active;
    this.audit(db, me, active ? 'user.activate' : 'user.deactivate', 'profiles', userId, null, { is_active: active });
    save(db);
  }
  async inviteUser(email: string, fullName: string, role: Role) {
    const db = load();
    const me = this.require(db, 'users.manage');
    if (!/^\S+@\S+\.\S+$/.test(email)) throw new ApiError('Enter a valid email', 'invalid', { email: 'Enter a valid email' });
    if (db.users.some((u) => u.email.toLowerCase() === email.toLowerCase())) throw new ApiError('This person already has an account', 'conflict');
    const row: DUser = { id: uid(), email, full_name: fullName, role, is_active: true, password: 'Welcome#2026' };
    db.users.push(row);
    this.audit(db, me, 'user.invite', 'profiles', row.id, null, { email, role });
    save(db);
  }

  // ---------------------------------------------------------------- audit & settings
  async listAudit(page: number, pageSize: number, filter?: { action?: string }): Promise<Page<AuditEntry>> {
    const db = load();
    this.require(db, 'audit.read');
    const rows = db.audit.filter((a) => !filter?.action || a.action.startsWith(filter.action));
    return delay({ rows: rows.slice((page - 1) * pageSize, page * pageSize), total: rows.length });
  }
  async getBrand() {
    const db = load();
    this.require(db, 'catalogue.read');
    return delay(clone(db.brand));
  }
  async saveBrand(b: BrandSettings) {
    const db = load();
    const u = this.require(db, 'settings.write');
    if (!b.business_name.trim()) throw new ApiError('Enter the business name', 'invalid', { business_name: 'Enter the business name' });
    const before = db.brand;
    db.brand = { business_name: b.business_name.trim().slice(0, 80), tagline: b.tagline.trim().slice(0, 160), theme: sanitizeTheme(b.theme) };
    this.audit(db, u, 'settings.brand', 'brand_settings', '1', before, db.brand);
    save(db);
  }
  // ---------------------------------------------------------------- Part B: media
  async listMedia(kind?: MediaKind) {
    const db = partB(load());
    this.require(db, 'catalogue.read');
    return delay(db.media.filter((m) => !m.deleted_at && (!kind || m.kind === kind)).map(({ deleted_at: _d, ...m }) => { void _d; return m; }).reverse());
  }
  async uploadMedia(file: Blob, meta: UploadMeta) {
    const db = partB(load());
    const u = this.require(db, 'catalogue.write');
    if (!['image/webp', 'image/jpeg', 'image/png'].includes(file.type)) throw new ApiError('Use a WebP, JPEG or PNG image', 'invalid');
    if (file.size > 5 * 1024 * 1024) throw new ApiError('Images must be under 5 MB', 'invalid');
    const url = await readAsDataURL(file);
    const used = db.media.filter((m) => !m.deleted_at && m.url.startsWith('data:')).reduce((n, m) => n + m.url.length, 0);
    if (used + url.length > DEMO_MEDIA_BUDGET) throw new ApiError('Demo storage in this browser is full. Delete a few uploads (the real media library holds 1 GB).', 'conflict');
    const row = { id: uid(), url, name: meta.name.slice(0, 160), kind: meta.kind, alt: meta.alt.slice(0, 200), width: meta.width, height: meta.height, bytes: file.size, created_at: now(), deleted_at: null };
    db.media.push(row);
    this.audit(db, u, 'media_assets.insert', 'media_assets', row.id, null, { name: row.name, kind: row.kind, bytes: row.bytes });
    save(db);
    const { deleted_at: _d, ...out } = row;
    void _d;
    return delay(out);
  }
  async updateMedia(id: string, patch: { name?: string; alt?: string; kind?: MediaKind }) {
    const db = partB(load());
    const u = this.require(db, 'catalogue.write');
    const m = db.media.find((x) => x.id === id && !x.deleted_at);
    if (!m) throw new ApiError('Photo not found', 'not_found');
    if ((patch.alt && UNSAFE_TEXT.test(patch.alt)) || (patch.name && UNSAFE_TEXT.test(patch.name))) throw new ApiError('Remove HTML or script code', 'invalid');
    Object.assign(m, patch);
    this.audit(db, u, 'media_assets.update', 'media_assets', id, null, patch);
    save(db);
  }
  async deleteMedia(id: string) {
    const db = partB(load());
    const u = this.require(db, 'catalogue.delete');
    const m = db.media.find((x) => x.id === id && !x.deleted_at);
    if (!m) throw new ApiError('Photo not found', 'not_found');
    const inUse = this.live(db).some((p) => p.images.some((i) => i.url === m.url)) || db.placements.some((pl) => pl.src === m.url) || db.poses.some((p) => p.image_url === m.url)
      || (db.tryonAssets ?? []).some((t) => t.image_url === m.url || t.image_left_url === m.url);
    if (inUse) throw new ApiError('This photo is in use by a product, try-on, pose or placement. Remove it there first.', 'conflict');
    m.deleted_at = now();
    this.audit(db, u, 'media_assets.delete', 'media_assets', id, { name: m.name }, null);
    save(db);
  }

  // ---------------------------------------------------------------- Part B: models and placements
  async listModels() {
    const db = partB(load());
    this.require(db, 'catalogue.read');
    return delay(db.models.map((m) => ({ ...m, poses: db.poses.filter((p) => p.model_id === m.id) })));
  }
  async saveModel(m: Omit<BrandModel, 'id' | 'poses'>, id?: string) {
    const db = partB(load());
    const u = this.require(db, 'catalogue.write');
    if (!m.name.trim()) throw new ApiError('Enter a name', 'invalid', { name: 'Enter a name' });
    if (m.is_default) db.models.forEach((x) => (x.is_default = x.id === id));
    if (id) {
      const i = db.models.findIndex((x) => x.id === id);
      if (i < 0) throw new ApiError('Model not found', 'not_found');
      const before = db.models[i];
      db.models[i] = { ...before, ...m, id };
      if (!m.usage_permission_confirmed) db.poses.filter((p) => p.model_id === id).forEach((p) => (p.status = 'draft'));
      this.audit(db, u, 'virtual_models.update', 'virtual_models', id, before, db.models[i]);
    } else {
      id = uid();
      db.models.push({ ...m, id });
      this.audit(db, u, 'virtual_models.insert', 'virtual_models', id, null, m);
    }
    save(db);
    return delay(id);
  }
  async savePose(p: Omit<ModelPose, 'id' | 'status'>, id?: string) {
    const db = partB(load());
    const u = this.require(db, 'catalogue.write');
    if (!/^[a-z0-9-]{1,60}$/.test(p.slug)) throw new ApiError('Use lowercase letters, numbers and dashes for the pose name', 'invalid', { slug: 'Lowercase letters, numbers and dashes' });
    if (!db.models.some((m) => m.id === p.model_id)) throw new ApiError('Model not found', 'not_found');
    if (id) {
      const i = db.poses.findIndex((x) => x.id === id);
      if (i < 0) throw new ApiError('Pose not found', 'not_found');
      if (p.kind === 'look' && db.placements.some((pl) => pl.pose_id === id)) throw new ApiError('This pose has placements; a photo already wearing jewellery cannot hold them', 'conflict');
      db.poses[i] = { ...db.poses[i], ...p, id };
    } else {
      id = uid();
      db.poses.push({ ...p, id, status: 'draft' });
    }
    this.audit(db, u, 'model_poses.save', 'model_poses', id, null, { slug: p.slug, kind: p.kind });
    save(db);
    return delay(id);
  }
  async setPoseStatus(id: string, status: 'draft' | 'published') {
    const db = partB(load());
    const u = this.require(db, 'catalogue.write');
    const p = db.poses.find((x) => x.id === id);
    if (!p) throw new ApiError('Pose not found', 'not_found');
    const m = db.models.find((x) => x.id === p.model_id);
    if (status === 'published' && !m?.usage_permission_confirmed) throw new ApiError("Confirm the model's permission for commercial use before publishing", 'invalid');
    if (status === 'published' && !p.image_url) throw new ApiError('Add the pose photo before publishing', 'invalid');
    p.status = status;
    this.audit(db, u, `model_poses.${status === 'published' ? 'publish' : 'unpublish'}`, 'model_poses', id, null, { status });
    save(db);
  }
  async listPlacements(poseId: string) {
    const db = partB(load());
    this.require(db, 'catalogue.read');
    return delay(db.placements.filter((p) => p.pose_id === poseId));
  }
  private checkPlacement(db: DB & PartB, p: PlacementInput) {
    const pose = db.poses.find((x) => x.id === p.pose_id);
    if (!pose) throw new ApiError('Pose not found', 'not_found');
    if (pose.kind !== 'clean') throw new ApiError('Jewellery can only be placed on a clean model photo, not on a photo that already shows jewellery', 'invalid');
    if (!this.live(db).some((x) => x.id === p.product_id)) throw new ApiError('Product not found', 'not_found');
    const nums = [p.x, p.y, p.w, p.h, p.rotation, p.opacity, p.z];
    if (nums.some((n) => !Number.isFinite(n)) || p.w <= 0 || p.h <= 0 || p.w > 3 || p.h > 3 || p.opacity < 0 || p.opacity > 1 || Math.abs(p.rotation) > 360)
      throw new ApiError('Placement values are out of range', 'invalid');
  }
  async savePlacement(p: PlacementInput, id?: string) {
    const db = partB(load());
    const u = this.require(db, 'catalogue.write');
    this.checkPlacement(db, p);
    const t = now();
    if (id) {
      const i = db.placements.findIndex((x) => x.id === id);
      if (i < 0) throw new ApiError('Placement not found', 'not_found');
      const before = db.placements[i];
      // editing a published placement keeps the live one and saves a new draft
      if (before.status === 'published') {
        const draft = { ...before, ...p, id: uid(), status: 'draft' as const, updated_at: t };
        db.placements.push(draft);
        id = draft.id;
      } else db.placements[i] = { ...before, ...p, id, updated_at: t };
    } else {
      id = uid();
      db.placements.push({ ...p, id, status: 'draft', version: 0, updated_at: t });
    }
    this.audit(db, u, 'jewellery_placements.save', 'jewellery_placements', id, null, p);
    save(db);
    return delay(id);
  }
  async publishPlacement(id: string) {
    const db = partB(load());
    const u = this.require(db, 'catalogue.write');
    const pl = db.placements.find((x) => x.id === id);
    if (!pl) throw new ApiError('Placement not found', 'not_found');
    if (!pl.src) throw new ApiError('Choose a jewellery cut-out before publishing', 'invalid');
    for (const o of db.placements) if (o.id !== id && o.product_id === pl.product_id && o.pose_id === pl.pose_id && o.slot === pl.slot && (o.side ?? '') === (pl.side ?? '') && o.status === 'published') o.status = 'draft';
    pl.status = 'published';
    pl.version += 1;
    pl.updated_at = now();
    this.audit(db, u, 'jewellery_placements.publish', 'jewellery_placements', id, null, { version: pl.version });
    save(db);
  }
  async unpublishPlacement(id: string) {
    const db = partB(load());
    const u = this.require(db, 'catalogue.write');
    const pl = db.placements.find((x) => x.id === id);
    if (!pl) throw new ApiError('Placement not found', 'not_found');
    pl.status = 'draft';
    this.audit(db, u, 'jewellery_placements.unpublish', 'jewellery_placements', id, null, null);
    save(db);
  }
  async deletePlacement(id: string) {
    const db = partB(load());
    const u = this.require(db, 'catalogue.delete');
    const pl = db.placements.find((x) => x.id === id);
    if (!pl) throw new ApiError('Placement not found', 'not_found');
    db.placements = db.placements.filter((x) => x.id !== id);
    this.audit(db, u, 'jewellery_placements.delete', 'jewellery_placements', id, pl, null);
    save(db);
  }

  // ---------------------------------------------------------------- Part B: content and showroom
  async listContent() {
    const db = partB(load());
    this.require(db, 'catalogue.read');
    return delay(clone(db.content));
  }
  async saveContent(key: string, body: string, status: 'draft' | 'published') {
    const db = partB(load());
    const u = this.require(db, 'catalogue.write');
    const c = db.content.find((x) => x.key === key);
    if (!c) throw new ApiError('Unknown content', 'not_found');
    if (UNSAFE_TEXT.test(body) || (key === 'announcement' && /[<>]/.test(body))) throw new ApiError('Plain text only: remove HTML or script code', 'invalid');
    if (body.length > (key === 'announcement' ? 200 : 20000)) throw new ApiError('This text is too long', 'invalid');
    const before = { ...c };
    Object.assign(c, { body, status, updated_at: now() });
    this.audit(db, u, `website_content.${status === 'published' ? 'publish' : 'save'}`, 'website_content', key, before, c);
    save(db);
  }
  async getShowroom() {
    const db = partB(load());
    this.require(db, 'catalogue.read');
    return delay(clone(db.showroom));
  }
  async publishShowroom(next: ShowroomSettings) {
    const db = partB(load());
    const u = this.require(db, 'settings.write');
    if (!Array.isArray(next.config.category_order) || !Array.isArray(next.config.hidden)) throw new ApiError('Invalid showroom configuration', 'invalid');
    const before = db.showroom;
    db.showroom = { config: { category_order: next.config.category_order, hidden: next.config.hidden, default_look: next.config.default_look || undefined }, intro_enabled: !!next.intro_enabled, intro_duration_ms: Math.max(0, Math.min(15000, Math.round(next.intro_duration_ms))) };
    this.audit(db, u, 'showroom.publish', 'showroom_configurations', null, before, db.showroom);
    save(db);
  }

  // ---------------------------------------------------------------- Part B: CSV import
  async importProducts(rows: ProductInput[]) {
    const db = load();
    this.require(db, 'catalogue.write');
    if (rows.length > 2000) throw new ApiError('Send up to 2000 rows', 'invalid');
    // validate everything first: all rows or none
    rows.forEach((r, i) => {
      const e = validateProduct(r);
      if (Object.keys(e).length) throw new ApiError(`Row ${i + 2}: ${Object.values(e)[0]}`, 'invalid');
    });
    const snapshot = JSON.stringify(db);
    try {
      for (const r of rows) {
        const existing = load().products.find((p) => p.sku === r.sku && !p.deleted_at);
        await this.saveProduct(r, existing?.id);
      }
    } catch (e) {
      save(JSON.parse(snapshot));
      throw e;
    }
    return rows.length;
  }
  // ---------------------------------------------------------------- Phase 4.2: checkout
  async quoteCart(items: CartItemIn[], state?: string | null, coupon?: string | null) {
    const db = load();
    const catById = new Map(db.categories.filter((c) => c.is_active && !c.deleted_at).map((c) => [c.id, c.slug]));
    const byId = new Map(this.live(db).filter((p) => p.status === 'active' && catById.has(p.category_id)).map((p) => [p.id, p]));
    const code = coupon?.trim().toUpperCase() ?? '';
    const c = code ? (db.coupons ?? []).find((x) => x.code === code) : undefined;
    const q = quoteCart(items, (id) => {
      const p = byId.get(id);
      if (!p) return undefined;
      const inv = db.inventory[p.id] ?? { on_hand: 0, reserved: 0, damaged: 0 };
      return { id: p.id, name: p.name, sku: p.sku, effective_price_minor: promoActive(p) ? p.promo_price_minor! : p.price_minor, tax_rate_bp: p.tax_rate_bp,
        available: inv.on_hand - inv.reserved, made_to_order: p.made_to_order, category: catById.get(p.category_id) ?? null };
    }, { ...DEFAULT_CHECKOUT, ...db.checkout }, state,
    code ? { code, found: c ? { ...c, categories: c.category_slugs, used: this.couponUsed(db, c.code) } : null } : null);
    return delay(q);
  }
  /** uses on orders that were not cancelled (as the database counts them) */
  private couponUsed(db: DB, code: string, email?: string) {
    return (db.orders ?? []).filter((o) => o.coupon_code === code && o.status !== 'cancelled' && (!email || o.contact.email.toLowerCase() === email.toLowerCase())).length;
  }
  async getCheckoutSettings() {
    const db = load();
    this.require(db, 'catalogue.read');
    return delay(clone({ ...DEFAULT_CHECKOUT, ...db.checkout }));
  }
  async saveCheckoutSettings(next: CheckoutSettings) {
    const db = load();
    const u = this.require(db, 'settings.write');
    const errors = validateCheckoutSettings(next);
    if (Object.keys(errors).length) throw new ApiError(Object.values(errors)[0], 'invalid', errors);
    const before = { ...DEFAULT_CHECKOUT, ...db.checkout };
    db.checkout = { ...next, ship_states: [...new Set(next.ship_states)] };
    this.audit(db, u, 'settings.checkout', 'checkout_settings', '1', before, db.checkout);
    save(db);
  }
  // ---------------------------------------------------------------- Phase 4.3: orders (same rules as place_order / set_order_status in SQL)
  private moveOrderStock(db: DB, productId: string, type: 'reserved' | 'released' | 'sold' | 'returned', qty: number, reason: string) {
    if (qty <= 0) return;
    const inv = db.inventory[productId] ?? { on_hand: 0, reserved: 0, damaged: 0 };
    const next = applyStock(inv, type, qty, reason);
    db.inventory[productId] = { on_hand: next.on_hand, reserved: next.reserved, damaged: next.damaged };
    db.transactions.unshift({ id: uid(), product_id: productId, txn_type: type, quantity: next.signed, on_hand_after: next.on_hand, reserved_after: next.reserved, reason, created_at: now() } as DB['transactions'][number]);
  }
  private expireOrders(db: DB) {
    let n = 0;
    for (const o of db.orders ?? []) {
      if (o.status === 'pending_payment' && o.payment_status === 'unpaid' && o.reservation_expires_at && o.reservation_expires_at < now()) {
        for (const [pid, q] of Object.entries(o.reserved)) this.moveOrderStock(db, pid, 'released', q, `Order ${o.order_number} expired unpaid`);
        o.reserved = {};
        o.status = 'cancelled';
        o.cancel_reason = 'Payment was not received in time';
        o.reservation_expires_at = null;
        this.addEvent(db, o, { at: now(), kind: 'expired', to_status: 'cancelled', note: 'Payment was not received in time; the pieces were released.' });
        n++;
      }
    }
    return n;
  }
  private orderView(o: DOrder): OrderView {
    const s = { ...DEFAULT_CHECKOUT, ...load().checkout };
    return {
      payment_method: o.payment_method, payment_reference: o.payment_reference, payment_submitted_at: o.payment_submitted_at, paid_at: o.paid_at, payment_note: o.payment_note,
      pay_to: o.payment_method === 'upi_manual' && o.status === 'pending_payment' && o.payment_status === 'unpaid' && s.upi_id ? { upi_id: s.upi_id, payee_name: s.upi_payee_name ?? '' } : null,
      order_number: o.order_number, token: o.token, status: o.status, payment_status: o.payment_status, placed_at: o.placed_at,
      reservation_expires_at: o.reservation_expires_at, contact: o.contact, address: o.address, items: o.items,
      subtotal_minor: o.subtotal_minor, shipping_minor: o.shipping_minor, tax_minor: o.tax_minor, tax_included: o.tax_included, total_minor: o.total_minor,
      events: o.events, shipment: o.shipment ?? null, discount_minor: o.discount_minor ?? 0, coupon_code: o.coupon_code ?? null,
    };
  }
  async placeOrder(input: PlaceOrderInput): Promise<PlaceOrderResult> {
    const db = load();
    db.orders ??= [];
    db.orderCounters ??= {};
    const me = demoCustomerSession();
    const email = (me ? me.email : input.contact.email).trim().toLowerCase();
    if (input.idempotency_key.length < 8 || input.idempotency_key.length > 80) return delay({ ok: false, reason: 'invalid', message: 'Please reload the page and try again' });
    const existing = db.orders.find((o) => o.idempotency_key === input.idempotency_key);
    if (existing) {
      return delay(existing.contact.email === email ? { ok: true, order_number: existing.order_number, token: existing.token } : { ok: false, reason: 'invalid', message: 'Please reload the page and try again' });
    }
    this.expireOrders(db);
    const fields: Record<string, string> = {};
    for (const [k, v] of Object.entries(validateContact({ ...input.contact, email }))) fields[k] = v;
    for (const [k, v] of Object.entries(validateAddress(input.address))) fields[`address.${k}`] = v;
    if (Object.keys(fields).length) return delay({ ok: false, reason: 'invalid', message: 'Please check your details', fields });
    const hourAgo = new Date(Date.now() - 3600_000).toISOString();
    if (db.orders.filter((o) => o.status === 'pending_payment' && o.contact.email === email && o.placed_at > hourAgo).length >= 3) {
      return delay({ ok: false, reason: 'too_many_pending', message: 'You already have unpaid orders waiting. Please complete or wait for them before placing another.' });
    }
    save(db);
    const q = await this.quoteCart(input.items, input.address.state, input.coupon_code);
    if (q.coupon?.problem) return { ok: false, reason: 'coupon', message: `The code ${q.coupon.code} cannot be used: please remove it or try another.`, quote: q };
    if (!q.can_checkout) return { ok: false, reason: 'quote', message: 'Your bag needs a look before ordering', quote: q };
    if (q.total_minor !== input.expected_total_minor) return { ok: false, reason: 'total_changed', message: 'The total has changed. Please check it before ordering.', quote: q };

    const db2 = load();
    db2.orders ??= [];
    db2.orderCounters ??= {};
    const s = { ...DEFAULT_CHECKOUT, ...db2.checkout };
    const cod = input.payment_method === 'cod';
    if (cod && !s.cod_enabled) return { ok: false, reason: 'payment', message: 'Cash on delivery is not available. Please choose another way to pay.' };
    if (cod && s.cod_max_order_minor != null && q.total_minor > s.cod_max_order_minor) return { ok: false, reason: 'payment', message: 'Cash on delivery is not available for this amount. Please choose another way to pay.' };
    if (input.payment_method === 'upi_manual' && !(s.upi_enabled && s.upi_id)) return { ok: false, reason: 'payment', message: 'UPI payment is not available. Please choose another way to pay.' };
    if (!cod && input.payment_method !== 'upi_manual') return { ok: false, reason: 'payment', message: 'Choose how you would like to pay.' };
    if (q.coupon) {
      const cp = (db2.coupons ?? []).find((x) => x.code === q.coupon!.code)!;
      if (cp.usage_limit != null && this.couponUsed(db2, cp.code) >= cp.usage_limit) return { ok: false, reason: 'coupon', message: 'This code has just been fully used. Please remove it to continue.', quote: q };
      if (cp.per_customer_limit != null && this.couponUsed(db2, cp.code, email) >= cp.per_customer_limit) return { ok: false, reason: 'coupon', message: 'You have already used this code. Please remove it to continue.', quote: q };
    }
    const year = istYear();
    const n = (db2.orderCounters[year] ?? 0) + 1;
    db2.orderCounters[year] = n;
    const number = formatOrderNumber(s.order_prefix, year, n);
    const reserved: Record<string, number> = {};
    for (const l of q.lines) {
      const p = db2.products.find((x) => x.id === l.product_id)!;
      const inv = db2.inventory[p.id] ?? { on_hand: 0, reserved: 0, damaged: 0 };
      const avail = inv.on_hand - inv.reserved;
      if (!p.made_to_order && avail < l.quantity) return { ok: false, reason: 'stock_changed', message: 'Someone has just bought one of these pieces. Please check your bag.', quote: await this.quoteCart(input.items, input.address.state) };
      const hold = Math.min(l.quantity, Math.max(0, avail));
      this.moveOrderStock(db2, p.id, 'reserved', hold, `Order ${number}`);
      if (hold) reserved[p.id] = hold;
    }
    const t = now();
    const order: DOrder = {
      id: uid(), user_id: me?.id ?? null, order_number: number, token: newToken(), idempotency_key: input.idempotency_key,
      status: cod ? 'confirmed' : 'pending_payment', payment_status: 'unpaid', payment_method: input.payment_method,
      payment_reference: null, payment_submitted_at: null, paid_at: null, payment_note: '', pay_to: null, payment_proof_path: null,
      placed_at: t, reservation_expires_at: cod ? null : new Date(Date.now() + s.reservation_minutes * 60_000).toISOString(),
      contact: { full_name: input.contact.full_name.trim(), email, phone: input.contact.phone.trim() }, address: { ...input.address },
      items: q.lines.map((l) => ({ product_id: l.product_id, sku: l.sku, name: l.name, unit_price_minor: l.unit_price_minor, quantity: l.quantity, line_total_minor: l.line_total_minor })),
      line_extras: this.lineExtras(db2, q.lines, q.coupon && !q.coupon.problem ? q.coupon.code : null, q.discount_minor),
      subtotal_minor: q.subtotal_minor, discount_minor: q.discount_minor, coupon_code: q.coupon?.code ?? null, shipping_minor: q.shipping_minor ?? 0, tax_minor: q.tax_minor, tax_included: q.tax_included, total_minor: q.total_minor,
      events: [], notifications: [], shipment: null, cancel_reason: '', reserved,
    };
    db2.orders.unshift(order);
    this.addEvent(db2, order, { at: t, kind: 'placed', to_status: cod ? 'confirmed' : 'pending_payment', note: cod ? 'Order placed · cash on delivery' : 'Order placed · UPI' });
    this.audit(db2, null, 'order.placed', 'orders', order.id, null, { order_number: number, total_minor: q.total_minor });
    save(db2);
    return { ok: true, order_number: number, token: order.token };
  }
  async getOrder(token: string) {
    const db = load();
    if (this.expireOrders(db)) save(db);
    const o = /^[0-9a-f]{48}$/.test(token) ? (db.orders ?? []).find((x) => x.token === token) : undefined;
    return delay(o ? this.orderView(o) : null);
  }
  async listMyOrders(): Promise<OrderSummary[]> {
    const db = load();
    const me = demoCustomerSession();
    if (!me) return delay([]);
    return delay((db.orders ?? []).filter((o) => o.user_id === me.id).map((o) => ({
      order_number: o.order_number, token: o.token, status: o.status, payment_status: o.payment_status, placed_at: o.placed_at, total_minor: o.total_minor,
      items: o.items.reduce((n, i) => n + i.quantity, 0),
    })));
  }
  async listOrders(q: OrderQuery) {
    const db = load();
    this.require(db, 'orders.read');
    if (this.expireOrders(db)) save(db);
    const term = (q.search ?? '').trim().toLowerCase();
    const rows = (db.orders ?? []).filter((o) =>
      (!q.status || (q.status === 'open' ? !['delivered', 'cancelled'].includes(o.status) : o.status === q.status)) &&
      (!term || o.order_number.toLowerCase().includes(term) || o.contact.email.includes(term) || o.contact.full_name.toLowerCase().includes(term)));
    const page: AdminOrderRow[] = rows.slice((q.page - 1) * q.pageSize, q.page * q.pageSize).map((o) => ({
      id: o.id, order_number: o.order_number, placed_at: o.placed_at, contact_name: o.contact.full_name, contact_email: o.contact.email,
      total_minor: o.total_minor, status: o.status, payment_status: o.payment_status, items: o.items.reduce((n, i) => n + i.quantity, 0),
    }));
    return delay({ rows: page, total: rows.length });
  }
  async getAdminOrder(id: string): Promise<AdminOrder> {
    const db = load();
    this.require(db, 'orders.read');
    const o = (db.orders ?? []).find((x) => x.id === id);
    if (!o) throw new ApiError('Order not found', 'not_found');
    const { idempotency_key: _k, reserved: _r, ...rest } = o;
    void _k;
    void _r;
    return delay(clone(rest));
  }
  async setOrderStatus(id: string, to: OrderStatus, note: string) {
    const db = load();
    const u = this.require(db, 'orders.manage');
    const o = (db.orders ?? []).find((x) => x.id === id);
    if (!o) throw new ApiError('Order not found', 'not_found');
    if (/[<>]/.test(note) || note.length > 500) throw new ApiError('Notes cannot contain < or > and must be under 500 characters', 'invalid');
    if (!canMove(o.status, to)) throw new ApiError(`An order that is ${o.status.replace('_', ' ')} cannot become ${to.replace('_', ' ')}`, 'invalid');
    if (to === 'cancelled' && note.trim().length < 3) throw new ApiError('Give a reason for cancelling', 'invalid', { note: 'Give a reason for cancelling' });
    if (to === 'shipped' && !o.shipment) throw new ApiError('Add the courier and tracking number to ship the order', 'invalid');
    if (to === 'delivered' && o.shipment) o.shipment.delivered_at = now();
    if (to === 'cancelled' || to === 'shipped') {
      for (const [pid, q] of Object.entries(o.reserved)) this.moveOrderStock(db, pid, to === 'cancelled' ? 'released' : 'sold', q, `Order ${o.order_number} ${to}`);
      o.reserved = {};
    }
    const before = o.status;
    o.status = to;
    if (to !== 'pending_payment') o.reservation_expires_at = null;
    if (to === 'cancelled') o.cancel_reason = note.trim();
    this.addEvent(db, o, { at: now(), kind: 'status', to_status: to, note: note.trim() });
    this.audit(db, u, `order.${to}`, 'orders', o.id, { status: before }, { status: to, note });
    save(db);
  }
  // ---------------------------------------------------------------- Phase 4.4: cash on delivery and manual UPI (same rules as the SQL functions)
  async getPaymentOptions(): Promise<PaymentOptions> {
    const s = { ...DEFAULT_CHECKOUT, ...load().checkout };
    return delay({ cod_enabled: s.cod_enabled, cod_max_order_minor: s.cod_max_order_minor, upi_enabled: s.upi_enabled && !!s.upi_id, min_order_minor: s.min_order_minor });
  }
  async submitPaymentProof(token: string, reference: string, screenshot: Blob | null) {
    const db = load();
    const o = (db.orders ?? []).find((x) => x.token === token);
    if (!o) throw new ApiError('Order not found', 'not_found');
    if (o.payment_method !== 'upi_manual' || o.status !== 'pending_payment' || o.payment_status !== 'unpaid') throw new ApiError('This order is not waiting for a UPI payment', 'invalid');
    if (!PAYMENT_REF_RE.test(reference)) throw new ApiError('Enter the UPI transaction reference (UTR) shown in your UPI app', 'invalid', { reference: 'Enter the reference (UTR) from your UPI app' });
    let path: string | null = null;
    if (screenshot) {
      if (!['image/webp', 'image/jpeg', 'image/png'].includes(screenshot.type)) throw new ApiError('Use a photo or screenshot (JPEG, PNG or WebP)', 'invalid');
      if (screenshot.size > 600_000) throw new ApiError('That screenshot is too large for the demo', 'invalid');
      path = `${token}/${Date.now()}.${screenshot.type.split('/')[1]}`;
      db.paymentProofs ??= {};
      db.paymentProofs[path] = await readAsDataURL(screenshot);
    }
    o.payment_status = 'pending_verification';
    o.payment_reference = reference;
    o.payment_proof_path = path;
    o.payment_submitted_at = now();
    this.addEvent(db, o, { at: now(), kind: 'payment', to_status: null, note: `Payment details sent by the customer (reference ${reference}). The store is checking its account.` });
    save(db);
    await delay(null);
  }
  async confirmPayment(orderId: string, reference: string, checkedAccount: boolean, note: string) {
    const db = load();
    const u = this.require(db, 'payments.confirm');
    const o = (db.orders ?? []).find((x) => x.id === orderId);
    if (!o) throw new ApiError('Order not found', 'not_found');
    if (!checkedAccount) throw new ApiError('Check that the money is in your bank or UPI account before marking the order paid', 'invalid');
    if (/[<>]/.test(note) || note.length > 300) throw new ApiError('Notes cannot contain < or > and must be under 300 characters', 'invalid');
    if (!['unpaid', 'pending_verification'].includes(o.payment_status)) throw new ApiError(`This order is already ${o.payment_status}`, 'invalid');
    if (o.status === 'cancelled') throw new ApiError('This order is cancelled', 'invalid');
    if (o.payment_method === 'cod' && !['shipped', 'delivered'].includes(o.status)) throw new ApiError('Cash on delivery is collected when the order is delivered', 'invalid');
    if (o.payment_method !== 'cod' && !PAYMENT_REF_RE.test(reference)) throw new ApiError('Enter the transaction reference from your bank or UPI app', 'invalid', { reference: 'Enter the reference from your bank or UPI app' });
    const wasPending = o.status === 'pending_payment';
    o.payment_status = 'paid';
    o.paid_at = now();
    o.payment_reference = reference || o.payment_reference;
    o.payment_note = note.trim();
    if (wasPending) o.status = 'confirmed';
    o.reservation_expires_at = null;
    this.addEvent(db, o, { at: now(), kind: 'payment', to_status: wasPending ? 'confirmed' : null, note: o.payment_method === 'cod' ? 'Cash payment received' : 'Payment received' });
    this.audit(db, u, 'order.paid', 'orders', o.id, { payment_status: 'unpaid' }, { payment_status: 'paid', reference, note });
    save(db);
    await delay(null);
  }
  async rejectPayment(orderId: string, reason: string) {
    const db = load();
    const u = this.require(db, 'payments.confirm');
    const o = (db.orders ?? []).find((x) => x.id === orderId);
    if (!o) throw new ApiError('Order not found', 'not_found');
    if (reason.trim().length < 3 || /[<>]/.test(reason) || reason.length > 300) throw new ApiError('Write a short reason the customer will see', 'invalid', { reason: 'Write a short reason the customer will see' });
    if (o.payment_status !== 'pending_verification') throw new ApiError('There is no payment waiting to be checked', 'invalid');
    const s = { ...DEFAULT_CHECKOUT, ...db.checkout };
    o.payment_status = 'unpaid';
    o.payment_note = reason.trim();
    o.reservation_expires_at = new Date(Date.now() + s.reservation_minutes * 60_000).toISOString();
    this.addEvent(db, o, { at: now(), kind: 'payment', to_status: null, note: `Payment not found: ${reason.trim()}` });
    this.audit(db, u, 'order.payment_rejected', 'orders', o.id, null, { reason });
    save(db);
    await delay(null);
  }
  async paymentProofUrl(path: string) {
    const db = load();
    this.require(db, 'orders.manage');
    const url = db.paymentProofs?.[path];
    if (!url) throw new ApiError('Screenshot not found', 'not_found');
    return delay(url);
  }
  // ---------------------------------------------------------------- Phase 4.6: shipping and customer messages
  /** Records an order event and queues the customer message it calls for (same mapping as the database trigger). */
  private addEvent(db: DB, o: DOrder, e: OrderEvent) {
    o.events.push(e);
    o.notifications ??= [];
    const kind = notificationFor(e);
    if (!kind) return;
    let wants = true;
    if (o.user_id) {
      try {
        const all = JSON.parse(localStorage.getItem('ai-demo-customers-v1') ?? '[]') as { id: string; order_updates_email?: boolean }[];
        wants = all.find((c) => c.id === o.user_id)?.order_updates_email !== false;
      } catch {
        /* default: send */
      }
    }
    void db;
    o.notifications.push({ id: uid(), kind, status: wants ? 'queued' : 'skipped', sent_via: null, sent_at: null, created_at: e.at });
  }
  private couriers(db: DB): Courier[] {
    db.couriers ??= ['India Post', 'Blue Dart', 'DTDC', 'Delhivery', 'Ekart', 'Xpressbees', 'Shadowfax', 'Professional Couriers', 'Hand delivery by the store'].map((name, i) => ({
      id: uid(), name, tracking_url_template: null, needs_tracking_number: i < 8, is_active: true, display_order: i + 1,
    }));
    return db.couriers;
  }
  async listCouriers() {
    const db = load();
    this.require(db, 'orders.read');
    const list = this.couriers(db);
    save(db);
    return delay(clone([...list].sort((a, b) => a.display_order - b.display_order)));
  }
  async saveCourier(c: CourierInput, id?: string) {
    const db = load();
    const u = this.require(db, 'settings.write');
    const errors = validateCourier(c);
    if (Object.keys(errors).length) throw new ApiError(Object.values(errors)[0], 'invalid', errors);
    const list = this.couriers(db);
    if (list.some((x) => x.name.toLowerCase() === c.name.trim().toLowerCase() && x.id !== id)) throw new ApiError('A courier with this name exists', 'conflict', { name: 'Already in the list' });
    const row = { ...c, name: c.name.trim(), tracking_url_template: c.tracking_url_template?.trim() || null };
    if (id) Object.assign(list.find((x) => x.id === id) ?? {}, row);
    else list.push({ id: uid(), ...row });
    this.audit(db, u, id ? 'courier.update' : 'courier.create', 'couriers', id ?? row.name, null, row);
    save(db);
  }
  async saveShipment(orderId: string, courierId: string, tracking: string, expected: string | null, note: string) {
    const db = load();
    this.require(db, 'orders.manage');
    const o = (db.orders ?? []).find((x) => x.id === orderId);
    if (!o) throw new ApiError('Order not found', 'not_found');
    if (!['packed', 'shipped'].includes(o.status)) throw new ApiError('Only packed or shipped orders can have courier details', 'invalid');
    const c = this.couriers(db).find((x) => x.id === courierId && x.is_active);
    if (!c) throw new ApiError('Choose a courier', 'invalid', { courier: 'Choose a courier' });
    const trk = tracking.trim().toUpperCase();
    if (c.needs_tracking_number && !TRACKING_RE.test(trk)) throw new ApiError('Enter the tracking number (AWB) from the courier receipt', 'invalid', { tracking: 'Enter the tracking number (AWB)' });
    if (trk && !TRACKING_RE.test(trk)) throw new ApiError('The tracking number can only contain letters, numbers and -', 'invalid', { tracking: 'Letters, numbers and - only' });
    if (expected) {
      const today = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
      const max = new Date(Date.now() + 5.5 * 3600_000 + 60 * 86400_000).toISOString().slice(0, 10);
      if (expected < today || expected > max) throw new ApiError('The expected delivery date must be within the next 60 days', 'invalid', { expected: 'Within the next 60 days' });
    }
    const first = o.status === 'packed';
    o.shipment = { courier: c.name, courier_id: c.id, tracking_number: trk, tracking_url: trackingUrl(c.tracking_url_template, trk), expected_delivery: expected,
      shipped_at: o.shipment?.shipped_at ?? now(), delivered_at: null };
    save(db);
    if (first) await this.setOrderStatus(orderId, 'shipped', note);
    else {
      const db2 = load();
      const o2 = db2.orders!.find((x) => x.id === orderId)!;
      this.addEvent(db2, o2, { at: now(), kind: 'shipping', to_status: null, note: `Courier details updated: ${c.name}${trk ? ` · ${trk}` : ''}` });
      save(db2);
    }
  }
  async addTrackingUpdate(orderId: string, kind: TrackingKind, note: string) {
    const db = load();
    this.require(db, 'orders.manage');
    const o = (db.orders ?? []).find((x) => x.id === orderId);
    if (!o) throw new ApiError('Order not found', 'not_found');
    if (/[<>]/.test(note) || note.length > 300) throw new ApiError('Notes cannot contain < or > and must be under 300 characters', 'invalid');
    if (kind === 'note' && note.trim().length < 3) throw new ApiError('Write the update', 'invalid', { note: 'Write the update' });
    if (o.status !== 'shipped') throw new ApiError('Updates can be added while the order is on its way', 'invalid');
    this.addEvent(db, o, { at: now(), kind: 'shipping', to_status: null, note: trackingNote(kind, note) });
    save(db);
    await delay(null);
  }
  async listMessages(q: { status: 'queued' | 'all'; page: number; pageSize: number }) {
    const db = load();
    this.require(db, 'orders.manage');
    const rows: MessageRow[] = (db.orders ?? []).flatMap((o) => (o.notifications ?? []).map((n) => ({
      ...n, order_id: o.id, order_number: o.order_number, to_email: o.contact.email, to_phone: o.contact.phone,
    }))).filter((n) => q.status === 'all' || n.status === 'queued').sort((a, b) => b.created_at.localeCompare(a.created_at));
    return delay({ rows: rows.slice((q.page - 1) * q.pageSize, q.page * q.pageSize), total: rows.length });
  }
  async markMessageSent(id: string, via: 'email' | 'whatsapp' | 'other') {
    const db = load();
    const u = this.require(db, 'orders.manage');
    for (const o of db.orders ?? []) {
      const n = (o.notifications ?? []).find((x) => x.id === id);
      if (!n) continue;
      if (n.status !== 'queued') throw new ApiError('This message is not waiting to be sent', 'invalid');
      Object.assign(n, { status: 'sent', sent_via: via, sent_at: now(), sent_by: u.id });
      save(db);
      return delay(undefined);
    }
    throw new ApiError('Message not found', 'not_found');
  }
  // ---------------------------------------------------------------- Phase 4.7a: coupons
  async listCoupons(): Promise<Coupon[]> {
    const db = load();
    this.require(db, 'catalogue.read');
    return delay((db.coupons ?? []).map((c) => ({ ...clone(c), used: this.couponUsed(db, c.code) })));
  }
  async saveCoupon(c: CouponInput, id?: string) {
    const db = load();
    const u = this.require(db, 'settings.write');
    const errors = validateCoupon(c);
    if (Object.keys(errors).length) throw new ApiError(Object.values(errors)[0], 'invalid', errors);
    db.coupons ??= [];
    if (db.coupons.some((x) => x.code === c.code && x.id !== id)) throw new ApiError('This code already exists', 'conflict', { code: 'Already used' });
    if (id) Object.assign(db.coupons.find((x) => x.id === id) ?? {}, c);
    else db.coupons.push({ id: uid(), ...c });
    this.audit(db, u, id ? 'coupon.update' : 'coupon.create', 'coupons', id ?? c.code, null, c);
    save(db);
  }
  // ---------------------------------------------------------------- Phase 4.7b: invoices
  private lineExtras(db: DB, lines: { product_id: string; line_total_minor: number }[], code: string | null, discount: number) {
    const cp = code ? (db.coupons ?? []).find((c) => c.code === code) : undefined;
    const catOf = (pid: string) => db.categories.find((c) => c.id === db.products.find((p) => p.id === pid)?.category_id)?.slug ?? '';
    const shares = splitDiscount(lines.map((l) => l.line_total_minor), lines.map((l) => !!cp && (!cp.category_slugs.length || cp.category_slugs.includes(catOf(l.product_id)))), cp ? discount : 0);
    return lines.map((l, k) => ({ discount_minor: shares[k], tax_rate_bp: db.products.find((p) => p.id === l.product_id)?.tax_rate_bp ?? 0 }));
  }
  async getInvoiceSettings(): Promise<InvoiceSettings> {
    const db = load();
    this.require(db, 'catalogue.read');
    return delay({ ...DEFAULT_INVOICE_SETTINGS, ...db.invoiceSettings });
  }
  async saveInvoiceSettings(next: InvoiceSettings) {
    const db = load();
    const u = this.require(db, 'settings.write');
    const errors = validateInvoiceSettings(next);
    if (Object.keys(errors).length) throw new ApiError(Object.values(errors)[0], 'invalid', errors);
    this.audit(db, u, 'invoice_settings.update', 'invoice_settings', '1', db.invoiceSettings ?? null, next);
    db.invoiceSettings = { ...next };
    save(db);
  }
  async issueInvoice(orderNumber: string) {
    const db = load();
    const u = this.require(db, 'payments.confirm');
    const o = (db.orders ?? []).find((x) => x.order_number === orderNumber) as DOrder | undefined;
    if (!o) throw new ApiError('Order not found', 'not_found');
    if (o.invoice) return delay({ number: o.invoice.number, token: o.token });
    if (o.payment_status !== 'paid') throw new ApiError('An invoice can be made once the payment is confirmed', 'invalid');
    const s = { ...DEFAULT_INVOICE_SETTINGS, ...db.invoiceSettings };
    const cs = { ...DEFAULT_CHECKOUT, ...db.checkout };
    if (s.legal_name.trim().length < 2 || s.address.trim().length < 10 || !s.seller_state) throw new ApiError('Add your business name, address and state in Admin › Checkout › Invoice details first', 'invalid');
    if (cs.gst_registered && !s.gstin) throw new ApiError('Your shop is set as GST-registered: add the GSTIN in Invoice details first', 'invalid');
    const gst = cs.gst_registered;
    const intra = o.address.state.toLowerCase() === s.seller_state.toLowerCase();
    const items = o.items.map((i, k) => ({ ...i, discount_minor: o.line_extras?.[k]?.discount_minor ?? 0, tax_rate_bp: o.line_extras?.[k]?.tax_rate_bp ?? 0, hsn: null }))
      .sort((a, b) => a.name.localeCompare(b.name));
    const lines = buildInvoiceLines(items, gst, !!o.tax_included, intra, o.tax_minor, s.default_hsn);
    const t = now();
    const fy = financialYear(t);
    db.invoiceCounters ??= {};
    const n = (db.invoiceCounters[fy] ?? 0) + 1;
    db.invoiceCounters[fy] = n;
    const sum = (f: (l: (typeof lines)[number]) => number) => lines.reduce((a, l) => a + f(l), 0);
    const inv: Invoice = {
      number: invoiceNumber(s.prefix, fy, n), kind: gst ? 'tax_invoice' : 'invoice', issued_at: t, order_number: o.order_number, placed_at: o.placed_at,
      payment_method: o.payment_method ?? '', seller: { legal_name: s.legal_name, address: s.address, state: s.seller_state, gstin: gst ? s.gstin : null },
      buyer: { name: o.contact.full_name, phone: o.contact.phone, email: o.contact.email, address: { ...o.address } as unknown as Record<string, string> },
      place_of_supply: o.address.state, intra_state: intra, tax_included: !!o.tax_included, lines,
      subtotal_minor: o.subtotal_minor, discount_minor: o.discount_minor, coupon_code: o.coupon_code, shipping_minor: o.shipping_minor ?? 0,
      taxable_minor: sum((l) => l.taxable_minor), cgst_minor: sum((l) => l.cgst_minor), sgst_minor: sum((l) => l.sgst_minor), igst_minor: sum((l) => l.igst_minor),
      tax_minor: sum((l) => l.cgst_minor + l.sgst_minor + l.igst_minor), total_minor: o.total_minor, note: s.note,
    };
    o.invoice = inv;
    this.addEvent(db, o, { at: t, kind: 'note', to_status: null, note: `Invoice ${inv.number} issued` });
    this.audit(db, u, 'invoice.issued', 'invoices', inv.number, null, { order_number: o.order_number });
    save(db);
    return delay({ number: inv.number, token: o.token });
  }
  async getInvoice(token: string): Promise<Invoice | null> {
    const o = (load().orders ?? []).find((x) => x.token === token) as DOrder | undefined;
    return delay(o?.invoice ? clone(o.invoice) : null);
  }
  // ---------------------------------------------------------------- Phase 4.7c: reviews
  async getReviews(productId: string) {
    const db = load();
    return delay(summarise((db.reviews ?? []).filter((r) => r.product_id === productId && r.status === 'published')
      .map(({ id, rating, title, body, author_name, created_at }) => ({ id, rating, title, body, author_name, created_at }))));
  }
  private deliveredOrderWith(db: DB, userId: string, productId: string) {
    return (db.orders ?? []).find((o) => o.user_id === userId && o.status === 'delivered' && o.items.some((i) => i.product_id === productId));
  }
  async getReviewState(productId: string): Promise<ReviewState> {
    const db = load();
    const me = demoCustomerSession();
    if (!me) return delay({ state: 'sign_in' });
    const r = (db.reviews ?? []).find((x) => x.product_id === productId && x.user_id === me.id);
    if (r) return delay({ state: r.status, review: { rating: r.rating, title: r.title, body: r.body, reject_reason: r.reject_reason } });
    return delay({ state: this.deliveredOrderWith(db, me.id, productId) ? 'can_write' : 'not_bought' });
  }
  async submitReview(productId: string, input: ReviewInput) {
    const db = load();
    const me = demoCustomerSession();
    if (!me) throw new ApiError('Sign in with your customer account to write a review', 'forbidden');
    const o = this.deliveredOrderWith(db, me.id, productId);
    if (!o) throw new ApiError('Reviews are open to customers once their order with this piece is delivered', 'forbidden');
    const errors = validateReview(input);
    if (Object.keys(errors).length) throw new ApiError(Object.values(errors)[0], 'invalid', errors);
    db.reviews ??= [];
    const fields = { rating: input.rating, title: input.title.trim().slice(0, 80), body: input.body.trim(), author_name: authorName(o.contact.full_name), status: 'pending' as const, reject_reason: '' };
    const r = db.reviews.find((x) => x.product_id === productId && x.user_id === me.id);
    if (r) Object.assign(r, fields);
    else db.reviews.push({ id: uid(), product_id: productId, user_id: me.id, order_id: o.id, created_at: now(), ...fields });
    save(db);
  }
  async listReviews(status: ReviewStatus): Promise<AdminReview[]> {
    const db = load();
    this.require(db, 'catalogue.read');
    return delay((db.reviews ?? []).filter((r) => r.status === status).sort((a, b) => b.created_at.localeCompare(a.created_at)).map((r) => ({
      id: r.id, product_id: r.product_id, product_name: db.products.find((p) => p.id === r.product_id)?.name ?? '', rating: r.rating, title: r.title, body: r.body,
      author_name: r.author_name, status: r.status, reject_reason: r.reject_reason, created_at: r.created_at,
      order_number: (db.orders ?? []).find((o) => o.id === r.order_id)?.order_number ?? '',
    })));
  }
  async moderateReview(id: string, status: 'published' | 'rejected', reason = '') {
    const db = load();
    const u = this.require(db, 'reviews.moderate');
    const r = (db.reviews ?? []).find((x) => x.id === id);
    if (!r) throw new ApiError('Review not found', 'not_found');
    r.status = status;
    r.reject_reason = status === 'rejected' ? reason.trim().slice(0, 200) : '';
    this.audit(db, u, `review.${status}`, 'product_reviews', id, null, { reason });
    save(db);
  }
  // ---------------------------------------------------------------- Phase 4.7d: returns
  async getReturnSettings(): Promise<ReturnSettings> {
    const db = load();
    this.require(db, 'catalogue.read');
    return delay({ ...DEFAULT_RETURN_SETTINGS, ...db.returnSettings });
  }
  async saveReturnSettings(next: ReturnSettings) {
    const db = load();
    const u = this.require(db, 'settings.write');
    const errors = validateReturnSettings(next);
    if (Object.keys(errors).length) throw new ApiError(Object.values(errors)[0], 'invalid', errors);
    this.audit(db, u, 'return_settings.update', 'return_settings', '1', db.returnSettings ?? null, next);
    db.returnSettings = { ...next };
    save(db);
  }
  private orderLines(o: DOrder) {
    return o.items.map((i, k) => ({ id: `${o.id}:${k}`, name: i.name, sku: i.sku, quantity: i.quantity, line_total_minor: i.line_total_minor, discount_minor: o.line_extras?.[k]?.discount_minor ?? 0, product_id: i.product_id }));
  }
  async getReturnInfo(token: string): Promise<ReturnInfo | null> {
    const db = load();
    const o = (db.orders ?? []).find((x) => x.token === token) as DOrder | undefined;
    if (!o) return delay(null);
    const s = { ...DEFAULT_RETURN_SETTINGS, ...db.returnSettings };
    const rr = (db.returns ?? []).find((r) => r.order_id === o.id);
    const delivered = o.shipment?.delivered_at ?? null;
    const deadline = s.returns_enabled && delivered && s.window_days ? new Date(new Date(delivered).getTime() + s.window_days * 86_400_000).toISOString() : null;
    const availability: ReturnInfo['availability'] = rr ? 'requested' : !s.returns_enabled ? 'off' : o.status !== 'delivered' ? 'not_delivered' : !deadline || now() > deadline ? 'window_closed' : 'available';
    return delay({
      availability, window_days: s.returns_enabled ? s.window_days : null, policy_text: s.returns_enabled ? s.policy_text : '', deadline,
      items: this.orderLines(o).map(({ id, name, sku, quantity }) => ({ id, name, sku, quantity })).sort((a, b) => a.name.localeCompare(b.name)),
      request: rr ? { status: rr.status, items: rr.items, reason: rr.reason, details: rr.details, staff_note: rr.staff_note, refund_minor: rr.refund_minor, created_at: rr.created_at, refunded_at: rr.refunded_at } : null,
    });
  }
  async requestReturn(token: string, r: ReturnRequestInput) {
    const info = await this.getReturnInfo(token);
    if (!info) throw new ApiError('Order not found', 'not_found');
    if (info.availability !== 'available') throw new ApiError(info.availability === 'requested' ? 'A return has already been requested for this order' : 'Returns are not available for this order. Please contact the shop.', 'invalid');
    const errors = validateReturnRequest(r, info.items);
    if (Object.keys(errors).length) throw new ApiError(Object.values(errors)[0], 'invalid', errors);
    const db = load();
    const o = (db.orders ?? []).find((x) => x.token === token) as DOrder;
    const names = new Map(info.items.map((i) => [i.id, i.name]));
    db.returns ??= [];
    db.returns.push({ id: uid(), order_id: o.id, status: 'requested', items: r.items.map((i) => ({ item_id: i.item_id, name: names.get(i.item_id) ?? '', quantity: i.quantity })),
      reason: r.reason, details: r.details.trim(), staff_note: '', refund_minor: null, refund_reference: null, created_at: now(), refunded_at: null });
    this.addEvent(db, o, { at: now(), kind: 'note', to_status: null, note: 'Return requested' });
    save(db);
  }
  async listReturns(status: ReturnStatus | 'all'): Promise<AdminReturn[]> {
    const db = load();
    this.require(db, 'orders.read');
    return delay((db.returns ?? []).filter((r) => status === 'all' || r.status === status).sort((a, b) => b.created_at.localeCompare(a.created_at)).map((r) => {
      const o = (db.orders ?? []).find((x) => x.id === r.order_id) as DOrder;
      return { id: r.id, order_number: o.order_number, order_id: o.id, customer: o.contact.full_name, status: r.status, items: r.items, reason: r.reason, details: r.details,
        staff_note: r.staff_note, refund_minor: r.refund_minor, refund_reference: r.refund_reference, refundable_minor: refundable(r.items, this.orderLines(o)),
        payment_status: o.payment_status, created_at: r.created_at };
    }));
  }
  private returnFor(db: DB, id: string) {
    const r = (db.returns ?? []).find((x) => x.id === id);
    if (!r) throw new ApiError('Return not found', 'not_found');
    return { r, o: (db.orders ?? []).find((x) => x.id === r.order_id) as DOrder };
  }
  async decideReturn(id: string, approve: boolean, note: string) {
    const db = load();
    this.require(db, 'orders.manage');
    const { r, o } = this.returnFor(db, id);
    if (r.status !== 'requested') throw new ApiError('This return has already been decided', 'invalid');
    if (!approve && note.trim().length < 3) throw new ApiError('Tell the customer why', 'invalid', { note: 'Tell the customer why' });
    r.status = approve ? 'approved' : 'rejected';
    r.staff_note = note.trim().slice(0, 300);
    this.addEvent(db, o, { at: now(), kind: 'note', to_status: null, note: `${approve ? 'Return approved' : 'Return declined'}${note.trim() ? `: ${note.trim()}` : ''}` });
    save(db);
  }
  async receiveReturn(id: string) {
    const db = load();
    this.require(db, 'orders.manage');
    const { r, o } = this.returnFor(db, id);
    if (r.status !== 'approved') throw new ApiError('Only approved returns can be received', 'invalid');
    const lines = this.orderLines(o);
    for (const it of r.items) { const l = lines.find((x) => x.id === it.item_id); if (l?.product_id) this.moveOrderStock(db, l.product_id, 'returned', it.quantity, `Return ${o.order_number}`); }
    r.status = 'received';
    this.addEvent(db, o, { at: now(), kind: 'note', to_status: null, note: 'Returned pieces received by the shop' });
    save(db);
  }
  async recordRefund(id: string, amountMinor: number, reference: string, checked: boolean) {
    const db = load();
    const u = this.require(db, 'payments.confirm');
    const { r, o } = this.returnFor(db, id);
    if (r.status !== 'received') throw new ApiError('Record a refund once the pieces are received back', 'invalid');
    if (o.payment_status !== 'paid') throw new ApiError('This order is not marked paid, so there is nothing to refund', 'invalid');
    if (!checked) throw new ApiError('Confirm the refund has been sent', 'invalid', { checked: 'Tick this once the money has gone out' });
    if (!REFUND_REF_RE.test(reference)) throw new ApiError('Enter the refund reference from your bank or UPI app', 'invalid', { reference: 'Enter the reference' });
    const cap = refundable(r.items, this.orderLines(o));
    if (!Number.isInteger(amountMinor) || amountMinor < 1 || amountMinor > cap) throw new ApiError(`The refund can be up to ₹${(cap / 100).toLocaleString('en-IN')} for these pieces`, 'invalid', { amount: 'Too much' });
    r.status = 'refunded'; r.refund_minor = amountMinor; r.refund_reference = reference; r.refunded_at = now();
    const back = this.orderLines(o).every((l) => r.items.filter((i) => i.item_id === l.id).reduce((s, i) => s + i.quantity, 0) >= l.quantity);
    if (back) o.payment_status = 'refunded';
    this.addEvent(db, o, { at: now(), kind: 'note', to_status: null, note: `Refund sent: ₹${(amountMinor / 100).toFixed(2)}` });
    this.audit(db, u, 'return.refunded', 'return_requests', id, null, { amount_minor: amountMinor, reference });
    save(db);
  }
  async closeReturn(id: string, note: string) {
    const db = load();
    this.require(db, 'payments.confirm');
    const { r, o } = this.returnFor(db, id);
    if (r.status !== 'received') throw new ApiError('Only received returns can be closed', 'invalid');
    if (note.trim().length < 3) throw new ApiError('Add a short note', 'invalid', { note: 'Add a short note' });
    r.status = 'closed'; r.staff_note = note.trim().slice(0, 300);
    this.addEvent(db, o, { at: now(), kind: 'note', to_status: null, note: `Return closed: ${note.trim()}` });
    save(db);
  }
  // ---------------------------------------------------------------- Phase 4.8: reports
  async salesReport(from: string, to: string): Promise<SalesReport> {
    const db = load();
    this.require(db, 'orders.read');
    if (!from || !to || to < from) throw new ApiError('Choose a range of up to one year', 'invalid');
    const orders = (db.orders ?? []).map((o) => ({
      id: o.id, status: o.status, payment_status: o.payment_status, payment_method: o.payment_method, placed_at: o.placed_at, paid_at: o.paid_at,
      total_minor: o.total_minor, discount_minor: o.discount_minor ?? 0, coupon_code: o.coupon_code ?? null,
      items: o.items.map((i, k) => ({ name: i.name, sku: i.sku, quantity: i.quantity, line_total_minor: i.line_total_minor, discount_minor: (o as DOrder).line_extras?.[k]?.discount_minor ?? 0 })),
    }));
    const refunds = (db.returns ?? []).filter((r) => r.status === 'refunded' && r.refunded_at && r.refund_minor).map((r) => ({ refund_minor: r.refund_minor!, refunded_at: r.refunded_at! }));
    return delay(computeReport(orders, refunds, (db.returns ?? []).map((r) => r.created_at), from, to));
  }
  // ---------------------------------------------------------------- Phase 5.3: try-on assets and usage
  async listTryOnAssets(all = false): Promise<TryOnAssetRow[]> {
    const db = load();
    if (all) this.require(db, 'catalogue.read');
    const live = new Set(this.live(db).filter((p) => p.status === 'active').map((p) => p.id));
    return delay(clone((db.tryonAssets ?? []).filter((a) => all || (a.status === 'published' && live.has(a.product_id)))));
  }
  async saveTryOnAsset(a: TryOnAssetInput, id?: string) {
    const db = load();
    const u = this.require(db, 'catalogue.write');
    const errors = validateTryOnAsset(a);
    if (Object.keys(errors).length) throw new ApiError(Object.values(errors)[0], 'invalid', errors);
    db.tryonAssets ??= [];
    const clash = db.tryonAssets.find((x) => x.product_id === a.product_id && x.slot === a.slot && x.id !== id);
    if (clash) throw new ApiError('This piece already has a try-on image of this kind', 'conflict');
    if (id) Object.assign(db.tryonAssets.find((x) => x.id === id) ?? {}, a, { updated_at: now() });
    else db.tryonAssets.push({ ...a, id: uid(), updated_at: now() });
    this.audit(db, u, id ? 'tryon_asset.update' : 'tryon_asset.create', 'tryon_assets', id ?? a.product_id, null, a);
    save(db);
  }
  async deleteTryOnAsset(id: string) {
    const db = load();
    const u = this.require(db, 'catalogue.write');
    db.tryonAssets = (db.tryonAssets ?? []).filter((x) => x.id !== id);
    this.audit(db, u, 'tryon_asset.delete', 'tryon_assets', id, null, null);
    save(db);
  }
  async countTryOn(event: TryOnEvent, mode: 'model' | 'photo' | 'camera', productId?: string | null) {
    const db = load();
    db.tryonUsage ??= [];
    const day = istToday();
    const r = db.tryonUsage.find((x) => x.day === day && x.product_id === (productId ?? null) && x.mode === mode && x.event === event);
    if (r) r.count++;
    else db.tryonUsage.push({ day, product_id: productId ?? null, mode, event, count: 1 });
    save(db);
  }
  async tryOnOverview(days: number): Promise<TryOnOverview> {
    const db = load();
    this.require(db, 'catalogue.read');
    const since = new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
    const rows = (db.tryonUsage ?? []).filter((r) => r.day > since);
    const usage = new Map<string, { mode: 'model' | 'photo' | 'camera'; event: TryOnEvent; count: number }>();
    for (const r of rows) {
      const k = `${r.mode}|${r.event}`;
      const u = usage.get(k) ?? { mode: r.mode as 'model', event: r.event as TryOnEvent, count: 0 };
      u.count += r.count;
      usage.set(k, u);
    }
    const byP = new Map<string, { product_id: string; tried: number; added: number }>();
    for (const r of rows) if (r.product_id) {
      const p = byP.get(r.product_id) ?? { product_id: r.product_id, tried: 0, added: 0 };
      if (r.event === 'tried') p.tried += r.count;
      if (r.event === 'added_to_bag') p.added += r.count;
      byP.set(r.product_id, p);
    }
    return delay({ assets: (db.tryonAssets ?? []).map(({ product_id, slot, status }) => ({ product_id, slot, status })), usage: [...usage.values()],
      by_product: [...byP.values()].sort((a, b) => b.tried - a.tried) });
  }
  // ---------------------------------------------------------------- push notifications (demo: remembers the choice only)
  async pushSubscribeOrder(deviceToken: string, orderToken: string) {
    const db = load();
    if (!(db.orders ?? []).some((o) => o.token === orderToken)) throw new ApiError('Order not found', 'not_found');
    db.pushDevices = [...(db.pushDevices ?? []).filter((d) => !(d.token === deviceToken && d.order_token === orderToken)), { token: deviceToken, order_token: orderToken, staff: false }];
    save(db);
  }
  // the demo never sends email: it only reports that sending is not set up
  async emailStatus() {
    this.require(load(), 'orders.read');
    return { enabled: false, queued: 0, failed: 0, last_error: null };
  }
  async emailTest(): Promise<string> {
    const u = this.require(load(), 'orders.read');
    if (u.role !== 'owner') throw new ApiError('Only the owner can send a test email', 'forbidden');
    throw new ApiError('Email sending is not set up in the demo', 'invalid');
  }
  // the demo never sends WhatsApp messages
  async waStatus() {
    this.require(load(), 'orders.read');
    return { enabled: false, queued: 0, failed: 0, last_error: null };
  }
  async waSetEnabled(): Promise<void> {
    const u = this.require(load(), 'orders.read');
    if (u.role !== 'owner') throw new ApiError('Only the owner can change WhatsApp alerts', 'forbidden');
    throw new ApiError('WhatsApp alerts work on the live website only', 'invalid');
  }
  async waTest(): Promise<void> {
    throw new ApiError('WhatsApp alerts work on the live website only', 'invalid');
  }
  async pushSubscribeStaff(deviceToken: string) {
    const db = load();
    this.require(db, 'orders.read');
    db.pushDevices = [...(db.pushDevices ?? []).filter((d) => !(d.token === deviceToken && d.staff)), { token: deviceToken, order_token: null, staff: true }];
    save(db);
  }
  async pushUnsubscribe(deviceToken: string, orderToken: string | null) {
    const db = load();
    db.pushDevices = (db.pushDevices ?? []).filter((d) => !(d.token === deviceToken && (orderToken ? d.order_token === orderToken : d.staff)));
    save(db);
  }
  async pushState(deviceToken: string, orderToken: string | null) {
    return delay((load().pushDevices ?? []).some((d) => d.token === deviceToken && (orderToken ? d.order_token === orderToken : d.staff)));
  }
}

