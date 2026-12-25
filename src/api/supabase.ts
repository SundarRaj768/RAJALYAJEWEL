import { validateCourier } from '../domain/shipping';
import type { Courier, TrackingKind } from '../domain/shipping';
import type { AdminOrder, OrderStatus, OrderSummary, OrderView, PaymentOptions, PlaceOrderInput, PlaceOrderResult } from '../domain/orders';
import { validateCheckoutSettings, validateCoupon } from '../domain/checkout';
import { validateBanner } from '../domain/banners';
import type { CartItemIn, CheckoutSettings, Coupon, CouponInput, Quote } from '../domain/checkout';
import type { Invoice, InvoiceSettings } from '../domain/invoice';
import type { AdminReview, PublicReview, ReviewInput, ReviewState, ReviewStatus } from '../domain/reviews';
import type { SalesReport } from '../domain/reports';
import type { TryOnAssetInput, TryOnAssetRow, TryOnEvent, TryOnOverview } from '../tryon/engine/assets';
import { validateTryOnAsset } from '../tryon/engine/assets';
import type { AdminReturn, ReturnInfo, ReturnRequestInput, ReturnSettings, ReturnStatus } from '../domain/returns';
import { DEFAULT_RETURN_SETTINGS, validateReturnSettings } from '../domain/returns';
import { summarise, validateReview } from '../domain/reviews';
import { DEFAULT_INVOICE_SETTINGS, validateInvoiceSettings } from '../domain/invoice';
/**
 * Supabase backend. Uses only the anon key in the browser; every rule is
 * enforced by Row Level Security and the SQL functions in supabase/migrations.
 * Loaded on demand, only when VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are set.
 */
import { createClient } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';
import { discountPercent } from '../domain/rules';
import type { ProductInput, ProductStatus, Role, StockTxnType } from '../domain/rules';
import { sanitizeTheme } from '../theme/presets';
import { ApiError } from './types';
import type {
  AdminOrderRow, OrderQuery, CourierInput, MessageRow, AdminCategory, AdminCollection, Banner, BannerInput, PublicBanner, AdminProduct, AuditEntry, Backend, BrandModel, BrandSettings, ContentEntry, DashboardMetrics,
  MediaAsset, MediaKind, ModelPose, Page, Placement, PlacementInput, ProductQuery, PublicCatalogue, PublicPlacement, PublicProduct,
  ShowroomConfig, ShowroomSettings, StaffUser, StockTxn, UploadMeta, EmailStatus,
} from './types';

type Err = { message: string; code?: string; details?: string | null } | null;

/** Turns a PostgREST / Postgres error into a message a shop owner can act on. */
export function toApiError(e: Err | Error): ApiError {
  if (!e) return new ApiError('Something went wrong');
  const code = (e as { code?: string }).code;
  const msg = e.message ?? 'Something went wrong';
  if (code === '42501' || /permission denied|row-level security/i.test(msg)) return new ApiError('Your role does not allow this', 'forbidden');
  if (code === '23505') return new ApiError(/sku/i.test(msg) ? 'Another product already uses this SKU' : /slug/i.test(msg) ? 'This URL slug is already used' : 'This already exists', 'conflict');
  if (code === '23514' || code === '22023' || code === '23503') return new ApiError(msg.replace(/^.*?: /, ''), 'invalid');
  if (code === 'P0002' || code === 'PGRST116') return new ApiError('Not found', 'not_found');
  if (/fetch|network/i.test(msg)) return new ApiError('Cannot reach the server. Check the connection and try again.', 'network');
  return new ApiError(msg);
}
function check<T>(r: { data: T; error: Err }): T {
  if (r.error) throw toApiError(r.error);
  return r.data;
}

const PRODUCT_SELECT =
  '*, product_categories(name), product_images(url, kind, alt, display_order), inventory(on_hand, reserved, damaged, available, variant_id), collection_products(collection_id), product_costs(purchase_cost_minor)';

interface ProductRow extends Omit<ProductInput, 'collection_ids' | 'images' | 'purchase_cost_minor'> {
  id: string;
  legacy_id: string | null;
  discount_percent: number;
  published_at: string | null;
  updated_at: string;
  created_at: string;
  model_look: string | null;
  product_categories: { name: string } | null;
  product_images: { url: string; kind: ProductInput['images'][number]['kind']; alt: string; display_order: number }[];
  inventory: { on_hand: number; reserved: number; damaged: number; available: number; variant_id: string | null }[];
  collection_products: { collection_id: string }[];
  product_costs: { purchase_cost_minor: number } | { purchase_cost_minor: number }[] | null;
}

function mapProduct(r: ProductRow): AdminProduct {
  const inv = r.inventory.find((i) => i.variant_id === null) ?? { on_hand: 0, reserved: 0, damaged: 0, available: 0 };
  const cost = Array.isArray(r.product_costs) ? r.product_costs[0] : r.product_costs;
  const { product_categories, product_images, inventory: _i, collection_products, product_costs: _c, ...rest } = r;
  void _i; void _c;
  return {
    ...rest,
    price_minor: Number(r.price_minor),
    mrp_minor: r.mrp_minor == null ? null : Number(r.mrp_minor),
    promo_price_minor: r.promo_price_minor == null ? null : Number(r.promo_price_minor),
    weight_grams: r.weight_grams == null ? null : Number(r.weight_grams),
    discount_percent: Number(r.discount_percent),
    purchase_cost_minor: cost ? Number(cost.purchase_cost_minor) : null,
    category_name: product_categories?.name ?? '—',
    images: [...product_images].sort((a, b) => a.display_order - b.display_order).map(({ url, kind, alt }) => ({ url, kind, alt })),
    collection_ids: collection_products.map((c) => c.collection_id),
    on_hand: inv.on_hand, reserved: inv.reserved, damaged: inv.damaged, available: inv.available,
    has_model_preview: !!r.model_look,
  };
}

/** PostgREST `or` filters treat commas and parentheses as syntax. */
const safeSearch = (s: string) => s.replace(/[%,()*\\]/g, ' ').trim().slice(0, 60);

/** Sends the one-time bot-check pass with the request (the database checks it); turns its refusal into plain words. */
async function human<T extends { error: { message: string } | null }>(q: PromiseLike<T> & { setHeader?: (k: string, v: string) => unknown }, pass?: string | null): Promise<T> {
  if (pass && q.setHeader) q.setHeader('x-human', pass);
  const r = await q;
  if (r.error?.message?.startsWith('human_check:')) r.error.message = r.error.message.replace(/^human_check:\s*/, '');
  return r;
}

export class SupabaseBackend implements Backend {
  readonly mode = 'supabase' as const;
  readonly db: SupabaseClient;

  constructor(url: string, anonKey: string) {
    this.db = createClient(url, anonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' } });
  }

  // ---------------------------------------------------------------- public
  async loadCatalogue(): Promise<PublicCatalogue> {
    const [cats, cols, prods, imgs, rel, settings, pose, placements, content, showroom, banners] = await Promise.all([
      this.db.from('public_categories').select('*').order('display_order'),
      this.db.from('public_collections').select('*').order('display_order'),
      this.db.from('public_products').select('*').order('published_at', { ascending: false }).range(0, 999),
      this.db.from('public_product_images').select('product_id, url, kind, alt, display_order').order('display_order').range(0, 4999),
      this.db.from('public_related_products').select('product_id, related_id').range(0, 4999),
      this.db.from('public_settings').select('*').single(),
      // Part B: these are optional, so a missing view never blocks the catalogue
      this.db.from('public_studio_pose').select('*').maybeSingle(),
      this.db.from('public_placements').select('*').range(0, 4999),
      this.db.from('public_content').select('key, body'),
      this.db.from('public_showroom').select('config').maybeSingle(),
      this.db.from('public_banners').select('id, title, subtitle, image_url, link_url, display_order').order('display_order'),
    ]);
    const poseRow = pose.error ? null : (pose.data as { image_url: string; medium_url: string | null; thumb_url: string | null; width: number; height: number; face: { x: number; y: number; w: number; h: number } | null } | null);
    const num = (v: unknown) => Number(v);
    const images = new Map<string, PublicProduct['images']>();
    for (const im of check(imgs) as { product_id: string; url: string; kind: string; alt: string; display_order: number }[]) {
      const list = images.get(im.product_id) ?? [];
      list.push({ url: im.url, kind: im.kind, alt: im.alt, display_order: im.display_order });
      images.set(im.product_id, list);
    }
    const related = new Map<string, string[]>();
    for (const r of check(rel) as { product_id: string; related_id: string }[]) related.set(r.product_id, [...(related.get(r.product_id) ?? []), r.related_id]);
    const s = check(settings) as Record<string, unknown>;
    return {
      categories: check(cats) ?? [],
      collections: check(cols) ?? [],
      products: (check(prods) as Omit<PublicProduct, 'images' | 'related_ids'>[]).map((p) => ({
        ...p,
        price_minor: Number(p.price_minor),
        mrp_minor: p.mrp_minor == null ? null : Number(p.mrp_minor),
        effective_price_minor: Number(p.effective_price_minor),
        discount_percent: Number(p.discount_percent),
        images: images.get(p.id) ?? [],
        related_ids: related.get(p.id) ?? [],
      })),
      settings: {
        business_name: String(s.business_name ?? ''),
        tagline: String(s.tagline ?? ''),
        logo_url: (s.logo_url as string) ?? null,
        theme: sanitizeTheme(s.theme),
        contact: (s.contact as Record<string, string>) ?? {},
        social: (s.social as Record<string, string>) ?? {},
        intro_enabled: s.intro_enabled !== false,
        intro_duration_ms: Number(s.intro_duration_ms ?? 4200),
        show_stock_count: s.show_stock_count !== false,
      },
      studio: poseRow && !placements.error
        ? {
            pose: poseRow,
            placements: (placements.data as PublicPlacement[]).map((p) => ({ ...p, x: num(p.x), y: num(p.y), w: num(p.w), h: num(p.h), rotation: num(p.rotation), opacity: num(p.opacity), z: num(p.z) })),
          }
        : null,
      content: content.error ? {} : Object.fromEntries((content.data as { key: string; body: string }[]).map((c) => [c.key, c.body])),
      showroom: showroom.error || !showroom.data ? null : ((showroom.data as { config: ShowroomConfig }).config ?? null),
      banners: banners.error ? [] : ((banners.data ?? []) as PublicBanner[]),
      fetchedAt: new Date().toISOString(),
    };
  }

  // ---------------------------------------------------------------- auth
  private async staff(userId: string, email: string): Promise<StaffUser> {
    const [profile, role] = await Promise.all([
      this.db.from('profiles').select('full_name, is_active').eq('id', userId).maybeSingle(),
      this.db.rpc('current_app_role'),
    ]);
    const p = check(profile) as { full_name: string; is_active: boolean } | null;
    return { id: userId, email, full_name: p?.full_name ?? '', is_active: p?.is_active ?? false, role: (check(role) as Role | null) ?? null };
  }
  async signIn(email: string, password: string) {
    const r = await this.db.auth.signInWithPassword({ email: email.trim(), password });
    if (r.error || !r.data.user) throw new ApiError('Email or password is incorrect', 'auth');
    const u = await this.staff(r.data.user.id, r.data.user.email ?? email);
    if (!u.role || !u.is_active) {
      await this.db.auth.signOut();
      throw new ApiError('This account has no admin access. Ask the owner.', 'auth');
    }
    return u;
  }
  async signOut() {
    await this.db.auth.signOut();
  }
  async currentUser() {
    const { data } = await this.db.auth.getSession();
    const user = data.session?.user;
    if (!user) return null;
    const u = await this.staff(user.id, user.email ?? '');
    return u.role && u.is_active ? u : null;
  }
  async requestPasswordReset(email: string) {
    const r = await this.db.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/admin?reset=1` });
    if (r.error) throw toApiError(r.error);
  }
  async updatePassword(password: string) {
    if (password.length < 10) throw new ApiError('Use at least 10 characters', 'invalid');
    const r = await this.db.auth.updateUser({ password });
    if (r.error) throw new ApiError(r.error.message, 'invalid');
  }

  onAuthChange(cb: (u: StaffUser | null) => void) {
    const { data } = this.db.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT' || !session?.user) cb(null);
      else if (event === 'TOKEN_REFRESHED' || event === 'SIGNED_IN') void this.currentUser().then(cb).catch(() => cb(null));
    });
    return () => data.subscription.unsubscribe();
  }

  // ---------------------------------------------------------------- dashboard
  async dashboard(): Promise<DashboardMetrics> {
    const [prods, status, cats, cols, imgs] = await Promise.all([
      this.db.from('products').select('id, name, status, updated_at, is_featured, category_id, model_look').is('deleted_at', null).range(0, 4999),
      this.db.from('inventory_status').select('product_id, available, stock_status, status').is('variant_id', null).range(0, 4999),
      this.db.from('product_categories').select('id, name').is('deleted_at', null),
      this.db.from('collections').select('id', { count: 'exact', head: true }).is('deleted_at', null),
      this.db.from('product_images').select('product_id').eq('kind', 'main').range(0, 4999),
    ]);
    const ps = check(prods) as { id: string; name: string; status: ProductStatus; updated_at: string; is_featured: boolean; category_id: string; model_look: string | null }[];
    const st = check(status) as { product_id: string; available: number; stock_status: string; status: ProductStatus }[];
    const withMain = new Set((check(imgs) as { product_id: string }[]).map((i) => i.product_id));
    const sellable = st.filter((s) => s.status === 'active');
    const categories = check(cats) as { id: string; name: string }[];
    return {
      totalProducts: ps.length,
      active: ps.filter((p) => p.status === 'active').length,
      draft: ps.filter((p) => p.status === 'draft').length,
      inactive: ps.filter((p) => p.status === 'inactive').length,
      archived: ps.filter((p) => p.status === 'archived').length,
      categories: categories.length,
      collections: cols.count ?? 0,
      availableStock: sellable.reduce((t, s) => t + Math.max(0, s.available), 0),
      lowStock: sellable.filter((s) => s.stock_status === 'low_stock').length,
      outOfStock: sellable.filter((s) => s.stock_status === 'out_of_stock').length,
      featured: ps.filter((p) => p.status === 'active' && p.is_featured).length,
      missingImages: ps.filter((p) => !withMain.has(p.id)).length,
      withoutModelPreview: ps.filter((p) => !p.model_look).length,
      byCategory: categories.map((c) => ({ name: c.name, count: ps.filter((p) => p.category_id === c.id).length })),
      recentProducts: [...ps].sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 6).map(({ id, name, status, updated_at }) => ({ id, name, status, updated_at })),
      recentTransactions: await this.listTransactions(undefined, 6),
    };
  }

  // ---------------------------------------------------------------- products
  async listProducts(q: ProductQuery): Promise<Page<AdminProduct>> {
    let ids: string[] | null = null;
    if (q.stock && q.stock !== 'all') {
      const r = await this.db.from('inventory_status').select('product_id').is('variant_id', null)
        .in('stock_status', q.stock === 'low' ? ['low_stock'] : ['out_of_stock', 'made_to_order']);
      ids = (check(r) as { product_id: string }[]).map((x) => x.product_id);
    }
    let query = this.db.from('products').select(PRODUCT_SELECT, { count: 'exact' }).is('deleted_at', null);
    if (ids) query = query.in('id', ids.length ? ids : ['00000000-0000-0000-0000-000000000000']);
    if (q.status && q.status !== 'all') query = query.eq('status', q.status);
    if (q.category_id && q.category_id !== 'all') query = query.eq('category_id', q.category_id);
    const s = q.search ? safeSearch(q.search) : '';
    if (s) query = query.or(`name.ilike.%${s}%,sku.ilike.%${s}%`);
    const size = q.pageSize ?? 20, page = Math.max(1, q.page ?? 1);
    const asc = q.dir === 'asc';
    if (q.sort === 'stock') {
      // stock lives in another table: sort the (small) filtered set here
      const all = check(await query.range(0, 999)) as unknown as ProductRow[];
      const rows = all.map(mapProduct).sort((a, b) => (a.available - b.available) * (asc ? 1 : -1) || a.name.localeCompare(b.name));
      return { rows: rows.slice((page - 1) * size, page * size), total: rows.length };
    }
    const col = q.sort === 'name' ? 'name' : q.sort === 'price' ? 'price_minor' : 'updated_at';
    const r = await query.order(col, { ascending: asc }).order('name').range((page - 1) * size, page * size - 1);
    return { rows: (check(r) as unknown as ProductRow[]).map(mapProduct), total: r.count ?? 0 };
  }
  async getProduct(id: string) {
    const r = await this.db.from('products').select(PRODUCT_SELECT).eq('id', id).is('deleted_at', null).single();
    return mapProduct(check(r) as unknown as ProductRow);
  }
  async saveProduct(input: ProductInput, id?: string) {
    const me = await this.currentUser();
    const payload: Record<string, unknown> = { ...input };
    // the database ignores cost for roles without access; do not even send it
    if (!me || (me.role !== 'owner' && me.role !== 'product_manager')) delete payload.purchase_cost_minor;
    const r = await this.db.rpc('save_product', { p_id: id ?? null, p: payload });
    return this.getProduct(check(r) as string);
  }
  async staffToken() {
    const { data } = await this.db.auth.getSession();
    return data.session?.access_token ?? null;
  }
  async nextSku(categoryId: string) {
    return check(await this.db.rpc('next_sku', { p_category: categoryId })) as string;
  }
  async duplicateProduct(id: string) {
    const r = await this.db.rpc('duplicate_product', { p_id: id });
    return this.getProduct(check(r) as string);
  }
  async productOrderCount(id: string) {
    const n = check(await this.db.rpc('product_order_count', { p_id: id })) as number | null;
    if (n === null) throw new ApiError('Only the owner can delete products.', 'forbidden');
    return n;
  }
  async deleteProductPermanently(id: string) {
    const rows = check(await this.db.from('products').delete().eq('id', id).select('id')) as { id: string }[];
    if (!rows.length) throw new ApiError('Only the owner can delete products.', 'forbidden');
  }
  async getShowStockCount() {
    const r = check(await this.db.from('website_settings').select('show_stock_count').eq('id', 1).single()) as { show_stock_count: boolean };
    return r.show_stock_count !== false;
  }
  async setShowStockCount(show: boolean) {
    const rows = check(await this.db.from('website_settings').update({ show_stock_count: show }).eq('id', 1).select('id')) as { id: number }[];
    if (!rows.length) throw new ApiError('Only the owner can change this.', 'forbidden');
  }
  async setStatus(ids: string[], status: ProductStatus) {
    check(await this.db.rpc('set_products_status', { p_ids: ids, p_status: status }));
  }
  async setCategory(ids: string[], categoryId: string) {
    check(await this.db.rpc('set_products_category', { p_ids: ids, p_category: categoryId }));
  }

  // ---------------------------------------------------------------- categories & collections
  async listCategories(): Promise<AdminCategory[]> {
    const [cats, prods] = await Promise.all([
      this.db.from('product_categories').select('*').is('deleted_at', null).order('display_order'),
      this.db.from('products').select('category_id').is('deleted_at', null).range(0, 4999),
    ]);
    const counts = new Map<string, number>();
    for (const p of check(prods) as { category_id: string }[]) counts.set(p.category_id, (counts.get(p.category_id) ?? 0) + 1);
    return (check(cats) as AdminCategory[]).map((c) => ({ ...c, product_count: counts.get(c.id) ?? 0 }));
  }
  async saveCategory(c: Omit<AdminCategory, 'id' | 'product_count'>, id?: string) {
    const row = { name: c.name, slug: c.slug, description: c.description, icon: c.icon, image_url: c.image_url, display_order: c.display_order, is_active: c.is_active };
    check(id ? await this.db.from('product_categories').update(row).eq('id', id) : await this.db.from('product_categories').insert(row));
  }
  async deleteCategory(id: string) {
    check(await this.db.from('product_categories').update({ deleted_at: new Date().toISOString() }).eq('id', id));
  }
  async listBanners(): Promise<Banner[]> {
    return check(await this.db.from('banners').select('id, title, subtitle, image_url, link_url, status, starts_at, ends_at, display_order').order('display_order')) as Banner[];
  }
  async saveBanner(b: BannerInput, id?: string) {
    const err = validateBanner(b);
    if (err) throw new ApiError(Object.values(err)[0], 'invalid', err);
    const row = { title: b.title.trim(), subtitle: b.subtitle.trim(), image_url: b.image_url, link_url: b.link_url, status: b.status, starts_at: b.starts_at, ends_at: b.ends_at, display_order: b.display_order };
    check(id ? await this.db.from('banners').update({ ...row, updated_at: new Date().toISOString() }).eq('id', id) : await this.db.from('banners').insert(row));
  }
  async deleteBanner(id: string) {
    check(await this.db.from('banners').delete().eq('id', id));
  }
  async listCollections(): Promise<AdminCollection[]> {
    const r = await this.db.from('collections').select('*, collection_products(product_id, display_order)').is('deleted_at', null).order('display_order');
    return (check(r) as (AdminCollection & { collection_products: { product_id: string; display_order: number }[] })[]).map(({ collection_products, ...c }) => ({
      ...c,
      product_ids: [...collection_products].sort((a, b) => a.display_order - b.display_order).map((x) => x.product_id),
    }));
  }
  async saveCollection(c: Omit<AdminCollection, 'id'>, id?: string) {
    check(await this.db.rpc('save_collection', { p_id: id ?? null, p: c }));
  }
  async deleteCollection(id: string) {
    check(await this.db.from('collections').update({ deleted_at: new Date().toISOString() }).eq('id', id));
  }

  // ---------------------------------------------------------------- inventory
  async adjustStock(productId: string, type: StockTxnType, quantity: number, reason: string) {
    check(await this.db.rpc('adjust_stock', { p_product_id: productId, p_type: type, p_quantity: quantity, p_reason: reason }));
  }
  async listTransactions(productId?: string, limit = 50): Promise<StockTxn[]> {
    let q = this.db.from('inventory_transactions').select('*, products(name), profiles(email)').order('created_at', { ascending: false }).limit(limit);
    if (productId) q = q.eq('product_id', productId);
    return (check(await q) as (StockTxn & { products: { name: string } | null; profiles: { email: string } | null })[]).map(({ products, profiles, ...t }) => ({
      ...t,
      product_name: products?.name ?? '—',
      performed_by_email: profiles?.email ?? null,
    }));
  }

  // ---------------------------------------------------------------- users
  async listUsers(): Promise<StaffUser[]> {
    const r = await this.db.from('profiles').select('id, email, full_name, is_active, user_roles(role)').eq('kind', 'staff').order('email');
    return (check(r) as { id: string; email: string; full_name: string; is_active: boolean; user_roles: { role: Role } | { role: Role }[] | null }[]).map((u) => {
      const role = Array.isArray(u.user_roles) ? u.user_roles[0]?.role : u.user_roles?.role;
      return { id: u.id, email: u.email, full_name: u.full_name, is_active: u.is_active, role: role ?? null };
    });
  }
  async setUserRole(userId: string, role: Role) {
    check(await this.db.from('user_roles').upsert({ user_id: userId, role }, { onConflict: 'user_id' }));
  }
  async setUserActive(userId: string, active: boolean) {
    check(await this.db.from('profiles').update({ is_active: active }).eq('id', userId));
  }
  async inviteUser(email: string, fullName: string, role: Role) {
    // runs on the server with the service role key (supabase/functions/invite-staff)
    const r = await this.db.functions.invoke('invite-staff', { body: { email, full_name: fullName, role } });
    if (r.error) throw toApiError(r.error);
  }

  // ---------------------------------------------------------------- audit & settings
  async listAudit(page: number, pageSize: number, filter?: { action?: string }): Promise<Page<AuditEntry>> {
    let q = this.db.from('audit_logs').select('*', { count: 'exact' }).order('created_at', { ascending: false });
    if (filter?.action) q = q.like('action', `${filter.action.replace(/[%_]/g, '')}%`);
    const r = await q.range((page - 1) * pageSize, page * pageSize - 1);
    return { rows: check(r) as AuditEntry[], total: r.count ?? 0 };
  }
  async getBrand(): Promise<BrandSettings> {
    const r = check(await this.db.from('brand_settings').select('business_name, tagline, theme').eq('id', 1).single()) as BrandSettings;
    return { ...r, theme: sanitizeTheme(r.theme) };
  }
  async saveBrand(b: BrandSettings) {
    check(await this.db.from('brand_settings').update({ business_name: b.business_name, tagline: b.tagline, theme: sanitizeTheme(b.theme) }).eq('id', 1));
  }
  // ---------------------------------------------------------------- Part B: media (Supabase Storage bucket "media")
  async listMedia(kind?: MediaKind) {
    let q = this.db.from('media_assets').select('id, url, name, kind, alt, width, height, bytes, created_at').is('deleted_at', null).order('created_at', { ascending: false }).range(0, 999);
    if (kind) q = q.eq('kind', kind);
    return check(await q) as MediaAsset[];
  }
  async uploadMedia(file: Blob, meta: UploadMeta) {
    if (!['image/webp', 'image/jpeg', 'image/png'].includes(file.type)) throw new ApiError('Use a WebP, JPEG or PNG image', 'invalid');
    if (file.size > 5 * 1024 * 1024) throw new ApiError('Images must be under 5 MB', 'invalid');
    const ext = file.type === 'image/png' ? 'png' : file.type === 'image/jpeg' ? 'jpg' : 'webp';
    const path = `${meta.kind}/${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}.${ext}`;
    const up = await this.db.storage.from('media').upload(path, file, { contentType: file.type, cacheControl: '31536000', upsert: false });
    if (up.error) throw toApiError({ message: up.error.message });
    const url = this.db.storage.from('media').getPublicUrl(path).data.publicUrl;
    const r = await this.db.from('media_assets')
      .insert({ path, url, name: meta.name.slice(0, 160), kind: meta.kind, alt: meta.alt.slice(0, 200), width: meta.width, height: meta.height, bytes: file.size })
      .select('id, url, name, kind, alt, width, height, bytes, created_at').single();
    if (r.error) {
      await this.db.storage.from('media').remove([path]); // keep Storage and the table in step
      throw toApiError(r.error);
    }
    return r.data as MediaAsset;
  }
  async updateMedia(id: string, patch: { name?: string; alt?: string; kind?: MediaKind }) {
    check(await this.db.from('media_assets').update(patch).eq('id', id));
  }
  async deleteMedia(id: string) {
    const row = check(await this.db.from('media_assets').select('url, path').eq('id', id).single()) as { url: string; path: string | null };
    const [imgs, pls, poses, tryon, tryonLeft] = await Promise.all([
      this.db.from('product_images').select('id', { count: 'exact', head: true }).eq('url', row.url),
      this.db.from('jewellery_placements').select('id', { count: 'exact', head: true }).eq('src', row.url),
      this.db.from('model_poses').select('id', { count: 'exact', head: true }).eq('image_url', row.url),
      this.db.from('tryon_assets').select('id', { count: 'exact', head: true }).eq('image_url', row.url),
      this.db.from('tryon_assets').select('id', { count: 'exact', head: true }).eq('image_left_url', row.url),
    ]);
    if ((imgs.count ?? 0) + (pls.count ?? 0) + (poses.count ?? 0) + (tryon.count ?? 0) + (tryonLeft.count ?? 0) > 0) throw new ApiError('This photo is in use by a product, try-on, pose or placement. Remove it there first.', 'conflict');
    const r = await this.db.from('media_assets').delete().eq('id', id).select('id');
    if (!check(r)?.length) throw new ApiError('Your role does not allow this', 'forbidden');
    if (row.path) await this.db.storage.from('media').remove([row.path]);
  }

  // ---------------------------------------------------------------- Part B: models and placements
  async listModels() {
    const [m, p] = await Promise.all([
      this.db.from('virtual_models').select('id, name, description, is_active, is_default, usage_permission_confirmed').is('deleted_at', null).order('display_order'),
      this.db.from('model_poses').select('id, model_id, slug, label, kind, image_url, medium_url, thumb_url, width, height, face, status').order('display_order'),
    ]);
    const poses = check(p) as ModelPose[];
    return (check(m) as Omit<BrandModel, 'poses'>[]).map((x) => ({ ...x, poses: poses.filter((y) => y.model_id === x.id) }));
  }
  async saveModel(m: Omit<BrandModel, 'id' | 'poses'>, id?: string) {
    if (m.is_default) check(await this.db.from('virtual_models').update({ is_default: false }).neq('id', id ?? '00000000-0000-0000-0000-000000000000'));
    if (!m.usage_permission_confirmed && id) check(await this.db.from('model_poses').update({ status: 'draft' }).eq('model_id', id));
    const r = id
      ? await this.db.from('virtual_models').update(m).eq('id', id).select('id').single()
      : await this.db.from('virtual_models').insert(m).select('id').single();
    return (check(r) as { id: string }).id;
  }
  async savePose(p: Omit<ModelPose, 'id' | 'status'>, id?: string) {
    const r = id
      ? await this.db.from('model_poses').update(p).eq('id', id).select('id').single()
      : await this.db.from('model_poses').insert(p).select('id').single();
    return (check(r) as { id: string }).id;
  }
  async setPoseStatus(id: string, status: 'draft' | 'published') {
    check(await this.db.from('model_poses').update({ status }).eq('id', id));
  }
  async listPlacements(poseId: string) {
    const rows = check(await this.db.from('jewellery_placements').select('id, product_id, pose_id, slot, side, src, x, y, w, h, rotation, opacity, z, flip_x, status, version, updated_at').eq('pose_id', poseId)) as Placement[];
    return rows.map((p) => ({ ...p, x: Number(p.x), y: Number(p.y), w: Number(p.w), h: Number(p.h), rotation: Number(p.rotation), opacity: Number(p.opacity) }));
  }
  async savePlacement(p: PlacementInput, id?: string) {
    if (id) {
      const cur = check(await this.db.from('jewellery_placements').select('status').eq('id', id).single()) as { status: string };
      // editing a published placement keeps the live one and saves a new draft
      if (cur.status !== 'published') {
        check(await this.db.from('jewellery_placements').update(p).eq('id', id));
        return id;
      }
    }
    return (check(await this.db.from('jewellery_placements').insert({ ...p, status: 'draft' }).select('id').single()) as { id: string }).id;
  }
  async publishPlacement(id: string) {
    check(await this.db.rpc('publish_placement', { p_id: id }));
  }
  async unpublishPlacement(id: string) {
    check(await this.db.rpc('unpublish_placement', { p_id: id }));
  }
  async deletePlacement(id: string) {
    const r = await this.db.from('jewellery_placements').delete().eq('id', id).select('id');
    if (!check(r)?.length) throw new ApiError('Your role does not allow this', 'forbidden');
  }

  // ---------------------------------------------------------------- Part B: content and showroom
  async listContent() {
    return check(await this.db.from('website_content').select('key, title, body, status, updated_at').order('key')) as ContentEntry[];
  }
  async saveContent(key: string, body: string, status: 'draft' | 'published') {
    const r = await this.db.from('website_content').update({ body, status }).eq('key', key).select('key');
    if (!check(r)?.length) throw new ApiError('Your role does not allow this', 'forbidden');
  }
  async getShowroom(): Promise<ShowroomSettings> {
    const [c, w] = await Promise.all([
      this.db.from('showroom_configurations').select('config').eq('status', 'published').maybeSingle(),
      this.db.from('website_settings').select('intro_enabled, intro_duration_ms').eq('id', 1).single(),
    ]);
    const ws = check(w) as { intro_enabled: boolean; intro_duration_ms: number };
    const cfg = (check(c) as { config: ShowroomConfig } | null)?.config ?? { category_order: [], hidden: [] };
    return { config: cfg, intro_enabled: ws.intro_enabled, intro_duration_ms: ws.intro_duration_ms };
  }
  async publishShowroom(s: ShowroomSettings) {
    check(await this.db.rpc('publish_showroom', { p_config: s.config, p_intro_enabled: s.intro_enabled, p_intro_ms: Math.round(s.intro_duration_ms) }));
  }

  // ---------------------------------------------------------------- Part B: CSV import (one transaction in the database)
  async importProducts(rows: ProductInput[]) {
    const me = await this.currentUser();
    const payload = rows.map((r) => {
      const o: Record<string, unknown> = { ...r };
      if (!me || (me.role !== 'owner' && me.role !== 'product_manager')) delete o.purchase_cost_minor;
      return o;
    });
    return Number(check(await this.db.rpc('import_products', { p_rows: payload })));
  }
  // ---------------------------------------------------------------- Phase 4.2: checkout
  async quoteCart(items: CartItemIn[], state?: string | null, coupon?: string | null) {
    const r = await this.db.rpc('quote_cart', { p_items: items, p_state: state ?? null, p_coupon: coupon?.trim() || null });
    return check(r) as Quote;
  }
  async getCheckoutSettings() {
    const r = check(await this.db.from('checkout_settings')
      .select('checkout_enabled, shipping_fee_minor, free_shipping_above_minor, ship_states, gst_registered, prices_include_tax, min_order_minor, order_prefix, reservation_minutes, cod_enabled, cod_max_order_minor, upi_enabled, upi_id, upi_payee_name, site_url').eq('id', 1).single());
    return r as CheckoutSettings;
  }
  async saveCheckoutSettings(next: CheckoutSettings) {
    const errors = validateCheckoutSettings(next);
    if (Object.keys(errors).length) throw new ApiError(Object.values(errors)[0], 'invalid', errors);
    const rows = check(await this.db.from('checkout_settings').update({ ...next, ship_states: [...new Set(next.ship_states)] }).eq('id', 1).select('id')) as unknown[];
    if (!rows.length) throw new ApiError('Only the owner can change checkout settings', 'forbidden');
  }
  // ---------------------------------------------------------------- Phase 4.3: orders (place_order / set_order_status do the work in the database)
  async placeOrder(input: PlaceOrderInput) {
    const r = await human(this.db.rpc('place_order', {
      p_items: input.items, p_contact: input.contact, p_address: input.address, p_expected_total: input.expected_total_minor, p_key: input.idempotency_key,
      p_payment_method: input.payment_method, p_coupon: input.coupon_code?.trim() || null,
    }), input.human);
    return check(r) as PlaceOrderResult;
  }
  async getOrder(token: string) {
    return (check(await this.db.rpc('get_order', { p_token: token })) as OrderView | null) ?? null;
  }
  async listMyOrders() {
    const { data } = await this.db.auth.getUser();
    if (!data.user) return [];
    const rows = check(await this.db.from('orders')
      .select('order_number, public_token, status, payment_status, placed_at, total_minor, order_items(quantity)')
      .eq('user_id', data.user.id).order('placed_at', { ascending: false }).range(0, 199)) as {
        order_number: string; public_token: string; status: OrderStatus; payment_status: OrderSummary['payment_status']; placed_at: string; total_minor: number; order_items: { quantity: number }[];
      }[];
    return rows.map((o) => ({
      order_number: o.order_number, token: o.public_token, status: o.status, payment_status: o.payment_status, placed_at: o.placed_at,
      total_minor: Number(o.total_minor), items: o.order_items.reduce((n, i) => n + i.quantity, 0),
    }));
  }
  async listOrders(q: OrderQuery) {
    await this.db.rpc('expire_unpaid_orders');
    let query = this.db.from('orders')
      .select('id, order_number, placed_at, contact_name, contact_email, total_minor, status, payment_status, order_items(quantity)', { count: 'exact' })
      .order('placed_at', { ascending: false }).range((q.page - 1) * q.pageSize, q.page * q.pageSize - 1);
    if (q.status === 'open') query = query.not('status', 'in', '(delivered,cancelled)');
    else if (q.status) query = query.eq('status', q.status);
    const term = (q.search ?? '').trim().replace(/[%,()*]/g, '');
    if (term) query = query.or(`order_number.ilike.%${term}%,contact_email.ilike.%${term}%,contact_name.ilike.%${term}%`);
    const r = await query;
    const rows = check(r) as (Omit<AdminOrderRow, 'items'> & { order_items: { quantity: number }[] })[];
    return {
      rows: rows.map(({ order_items, ...o }) => ({ ...o, total_minor: Number(o.total_minor), items: order_items.reduce((n, i) => n + i.quantity, 0) })),
      total: r.count ?? rows.length,
    };
  }
  async getAdminOrder(id: string) {
    return check(await this.db.rpc('admin_order', { p_order: id })) as AdminOrder;
  }
  async setOrderStatus(id: string, to: OrderStatus, note: string) {
    check(await this.db.rpc('set_order_status', { p_order: id, p_to: to, p_note: note }));
  }
  // ---------------------------------------------------------------- Phase 4.4: cash on delivery and manual UPI
  async getPaymentOptions() {
    const r = check(await this.db.from('public_checkout_settings').select('cod_enabled, cod_max_order_minor, upi_enabled, min_order_minor').single()) as PaymentOptions;
    return { ...r, cod_max_order_minor: r.cod_max_order_minor == null ? null : Number(r.cod_max_order_minor), min_order_minor: Number(r.min_order_minor ?? 0) };
  }
  async submitPaymentProof(token: string, reference: string, screenshot: Blob | null) {
    let path: string | null = null;
    if (screenshot) {
      if (!['image/webp', 'image/jpeg', 'image/png'].includes(screenshot.type)) throw new ApiError('Use a photo or screenshot (JPEG, PNG or WebP)', 'invalid');
      if (screenshot.size > 5 * 1024 * 1024) throw new ApiError('Screenshots must be under 5 MB', 'invalid');
      path = `${token}/${Date.now()}.${screenshot.type.split('/')[1]}`;
      const up = await this.db.storage.from('payment-proofs').upload(path, screenshot, { contentType: screenshot.type, upsert: false });
      if (up.error) throw new ApiError('Could not upload the screenshot. You can send the reference without it.', 'unknown');
    }
    check(await this.db.rpc('submit_payment_proof', { p_token: token, p_reference: reference, p_proof_path: path }));
  }
  async confirmPayment(orderId: string, reference: string, checkedAccount: boolean, note: string) {
    check(await this.db.rpc('confirm_payment', { p_order: orderId, p_reference: reference, p_checked_account: checkedAccount, p_note: note }));
  }
  async rejectPayment(orderId: string, reason: string) {
    check(await this.db.rpc('reject_payment', { p_order: orderId, p_reason: reason }));
  }
  async paymentProofUrl(path: string) {
    const r = await this.db.storage.from('payment-proofs').createSignedUrl(path, 300);
    if (r.error || !r.data) throw new ApiError('Could not open the screenshot', 'forbidden');
    return r.data.signedUrl;
  }
  // ---------------------------------------------------------------- Phase 4.6: shipping and customer messages
  async listCouriers() {
    return check(await this.db.from('couriers').select('id, name, tracking_url_template, needs_tracking_number, is_active, display_order').order('display_order')) as Courier[];
  }
  async saveCourier(c: CourierInput, id?: string) {
    const errors = validateCourier(c);
    if (Object.keys(errors).length) throw new ApiError(Object.values(errors)[0], 'invalid', errors);
    const row = { ...c, name: c.name.trim(), tracking_url_template: c.tracking_url_template?.trim() || null };
    const r = id ? await this.db.from('couriers').update(row).eq('id', id).select('id') : await this.db.from('couriers').insert(row).select('id');
    const rows = check(r) as unknown[];
    if (!rows.length) throw new ApiError('Only the owner can change couriers', 'forbidden');
  }
  async saveShipment(orderId: string, courierId: string, tracking: string, expected: string | null, note: string) {
    check(await this.db.rpc('save_shipment', { p_order: orderId, p_courier: courierId, p_tracking: tracking, p_expected: expected, p_note: note }));
  }
  async addTrackingUpdate(orderId: string, kind: TrackingKind, note: string) {
    check(await this.db.rpc('add_tracking_update', { p_order: orderId, p_kind: kind, p_note: note }));
  }
  async listMessages(q: { status: 'queued' | 'all'; page: number; pageSize: number }) {
    let query = this.db.from('notifications')
      .select('id, kind, status, sent_via, sent_at, created_at, order_id, to_email, to_phone, orders(order_number)', { count: 'exact' })
      .order('created_at', { ascending: false }).range((q.page - 1) * q.pageSize, q.page * q.pageSize - 1);
    if (q.status === 'queued') query = query.eq('status', 'queued');
    const r = await query;
    const rows = check(r) as unknown as (Omit<MessageRow, 'order_number'> & { orders: { order_number: string } | { order_number: string }[] | null })[];
    return { rows: rows.map(({ orders, ...m }) => ({ ...m, order_number: (Array.isArray(orders) ? orders[0]?.order_number : orders?.order_number) ?? '' })), total: r.count ?? rows.length };
  }
  async markMessageSent(id: string, via: 'email' | 'whatsapp' | 'other') {
    check(await this.db.rpc('mark_notification_sent', { p_id: id, p_via: via }));
  }
  // ---------------------------------------------------------------- Phase 4.7a: coupons
  async listCoupons() {
    const rows = check(await this.db.from('coupons')
      .select('id, code, description, kind, value, min_order_minor, max_discount_minor, starts_at, ends_at, usage_limit, per_customer_limit, category_slugs, is_active, coupon_redemptions(orders(status))')
      .order('created_at', { ascending: false })) as unknown as (Omit<Coupon, 'used'> & { coupon_redemptions: { orders: { status: string } | { status: string }[] | null }[] })[];
    return rows.map(({ coupon_redemptions, ...c }) => ({
      ...c, value: Number(c.value), min_order_minor: Number(c.min_order_minor), max_discount_minor: c.max_discount_minor == null ? null : Number(c.max_discount_minor),
      used: coupon_redemptions.filter((r) => { const o = Array.isArray(r.orders) ? r.orders[0] : r.orders; return o && o.status !== 'cancelled'; }).length,
    }));
  }
  async saveCoupon(c: CouponInput, id?: string) {
    const errors = validateCoupon(c);
    if (Object.keys(errors).length) throw new ApiError(Object.values(errors)[0], 'invalid', errors);
    const r = id ? await this.db.from('coupons').update(c).eq('id', id).select('id') : await this.db.from('coupons').insert(c).select('id');
    if (r.error?.code === '23505') throw new ApiError('This code already exists', 'conflict', { code: 'Already used' });
    const rows = check(r) as unknown[];
    if (!rows.length) throw new ApiError('Only the owner can change coupons', 'forbidden');
  }
  // ---------------------------------------------------------------- Phase 4.7b: invoices
  async getInvoiceSettings(): Promise<InvoiceSettings> {
    const r = check(await this.db.from('invoice_settings').select('legal_name, address, seller_state, gstin, prefix, default_hsn, note').eq('id', 1).maybeSingle()) as InvoiceSettings | null;
    return { ...DEFAULT_INVOICE_SETTINGS, ...r };
  }
  async saveInvoiceSettings(next: InvoiceSettings) {
    const errors = validateInvoiceSettings(next);
    if (Object.keys(errors).length) throw new ApiError(Object.values(errors)[0], 'invalid', errors);
    const rows = check(await this.db.from('invoice_settings').update({ ...next, gstin: next.gstin || null, default_hsn: next.default_hsn || null }).eq('id', 1).select('id')) as unknown[];
    if (!rows.length) throw new ApiError('Only the owner can change invoice details', 'forbidden');
  }
  async issueInvoice(orderNumber: string) {
    return check(await this.db.rpc('issue_invoice', { p_order_number: orderNumber })) as { number: string; token: string };
  }
  async getInvoice(token: string) {
    return (check(await this.db.rpc('get_invoice', { p_token: token })) as Invoice | null) ?? null;
  }
  // ---------------------------------------------------------------- Phase 4.7c: reviews
  async getReviews(productId: string) {
    const rows = check(await this.db.from('product_reviews').select('id, rating, title, body, author_name, created_at')
      .eq('product_id', productId).eq('status', 'published').order('created_at', { ascending: false }).limit(200)) as PublicReview[];
    return summarise(rows);
  }
  async getReviewState(productId: string) {
    const { data: s } = await this.db.auth.getSession();
    if (!s.session) return { state: 'sign_in' } as ReviewState;
    return check(await this.db.rpc('review_state', { p_product: productId })) as ReviewState;
  }
  async submitReview(productId: string, r: ReviewInput) {
    const errors = validateReview(r);
    if (Object.keys(errors).length) throw new ApiError(Object.values(errors)[0], 'invalid', errors);
    check(await human(this.db.rpc('submit_review', { p_product: productId, p_rating: r.rating, p_title: r.title.trim(), p_body: r.body.trim() }), r.human));
  }
  async listReviews(status: ReviewStatus) {
    return ((check(await this.db.rpc('admin_reviews', { p_status: status })) as AdminReview[] | null) ?? []);
  }
  async moderateReview(id: string, status: 'published' | 'rejected', reason = '') {
    check(await this.db.rpc('moderate_review', { p_id: id, p_status: status, p_reason: reason }));
  }
  // ---------------------------------------------------------------- Phase 4.7d: returns
  async getReturnSettings() {
    const r = check(await this.db.from('return_settings').select('returns_enabled, window_days, policy_text').eq('id', 1).maybeSingle()) as ReturnSettings | null;
    return { ...DEFAULT_RETURN_SETTINGS, ...r };
  }
  async saveReturnSettings(next: ReturnSettings) {
    const errors = validateReturnSettings(next);
    if (Object.keys(errors).length) throw new ApiError(Object.values(errors)[0], 'invalid', errors);
    const rows = check(await this.db.from('return_settings').update(next).eq('id', 1).select('id')) as unknown[];
    if (!rows.length) throw new ApiError('Only the owner can change returns', 'forbidden');
  }
  async getReturnInfo(token: string) {
    return (check(await this.db.rpc('return_info', { p_token: token })) as ReturnInfo | null) ?? null;
  }
  async requestReturn(token: string, r: ReturnRequestInput) {
    check(await human(this.db.rpc('request_return', { p_token: token, p_items: r.items, p_reason: r.reason, p_details: r.details.trim() }), r.human));
  }
  async listReturns(status: ReturnStatus | 'all') {
    return ((check(await this.db.rpc('admin_returns', { p_status: status })) as AdminReturn[] | null) ?? []).map((r) => ({ ...r, refundable_minor: Number(r.refundable_minor), refund_minor: r.refund_minor == null ? null : Number(r.refund_minor) }));
  }
  async decideReturn(id: string, approve: boolean, note: string) {
    check(await this.db.rpc('decide_return', { p_id: id, p_approve: approve, p_note: note }));
  }
  async receiveReturn(id: string) {
    check(await this.db.rpc('receive_return', { p_id: id }));
  }
  async recordRefund(id: string, amountMinor: number, reference: string, checked: boolean) {
    check(await this.db.rpc('record_refund', { p_id: id, p_amount: amountMinor, p_reference: reference.trim(), p_checked: checked }));
  }
  async closeReturn(id: string, note: string) {
    check(await this.db.rpc('close_return', { p_id: id, p_note: note }));
  }
  // ---------------------------------------------------------------- Phase 4.8: reports
  async salesReport(from: string, to: string) {
    const r = check(await this.db.rpc('sales_report', { p_from: from, p_to: to })) as SalesReport;
    const num = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, /_minor$|^orders$|^quantity$|^uses$|^cancelled$|_orders$|^orders_placed$|^returns_requested$/.test(k) ? Number(v) : v]));
    return { ...r, summary: num(r.summary) as SalesReport['summary'], daily: r.daily.map(num) as SalesReport['daily'], top_products: r.top_products.map(num) as SalesReport['top_products'],
      payment_methods: r.payment_methods.map(num) as SalesReport['payment_methods'], coupons: r.coupons.map(num) as SalesReport['coupons'] };
  }
  // ---------------------------------------------------------------- Phase 5.3: try-on assets and usage
  async listTryOnAssets(all = false) {
    let q = this.db.from('tryon_assets').select('id, product_id, slot, image_url, image_left_url, aspect, scale, dx, dy, rot, status, notes, updated_at');
    if (!all) q = q.eq('status', 'published');
    return ((check(await q) as TryOnAssetRow[]) ?? []).map((r) => ({ ...r, aspect: Number(r.aspect), scale: Number(r.scale), dx: Number(r.dx), dy: Number(r.dy), rot: Number(r.rot) }));
  }
  async saveTryOnAsset(a: TryOnAssetInput, id?: string) {
    const errors = validateTryOnAsset(a);
    if (Object.keys(errors).length) throw new ApiError(Object.values(errors)[0], 'invalid', errors);
    const r = id ? await this.db.from('tryon_assets').update(a).eq('id', id).select('id') : await this.db.from('tryon_assets').insert(a).select('id');
    if (r.error?.code === '23505') throw new ApiError('This piece already has a try-on image of this kind', 'conflict');
    const rows = check(r) as unknown[];
    if (!rows.length) throw new ApiError('Only the owner or a product manager can change try-on images', 'forbidden');
  }
  async deleteTryOnAsset(id: string) {
    check(await this.db.from('tryon_assets').delete().eq('id', id));
  }
  async countTryOn(event: TryOnEvent, mode: 'model' | 'photo' | 'camera', productId?: string | null) {
    await this.db.rpc('count_tryon', { p_event: event, p_mode: mode, p_product: productId ?? null });
  }
  async tryOnOverview(days: number) {
    return ((check(await this.db.rpc('tryon_overview', { p_days: days })) as TryOnOverview | null) ?? { assets: [], usage: [], by_product: [] });
  }
  // ---------------------------------------------------------------- push notifications (Firebase Cloud Messaging)
  async pushSubscribeOrder(deviceToken: string, orderToken: string) {
    const ok = check(await this.db.rpc('push_subscribe_order', { p_token: deviceToken, p_order_token: orderToken })) as boolean;
    if (!ok) throw new ApiError('Order not found', 'not_found');
  }
  async pushSubscribeStaff(deviceToken: string) {
    check(await this.db.rpc('push_subscribe_staff', { p_token: deviceToken }));
  }
  async pushUnsubscribe(deviceToken: string, orderToken: string | null) {
    check(await this.db.rpc('push_unsubscribe', { p_token: deviceToken, p_order_token: orderToken }));
  }
  async emailStatus() {
    return check(await this.db.rpc('email_status')) as EmailStatus;
  }
  async emailTest() {
    return check(await this.db.rpc('email_test')) as string;
  }
  async waStatus() {
    return check(await this.db.rpc('wa_status')) as EmailStatus;
  }
  async waSetEnabled(on: boolean) {
    // the sender is this project's wa-send Edge Function
    const url = `${String(import.meta.env.VITE_SUPABASE_URL ?? '').replace(/\/+$/, '')}/functions/v1/wa-send`;
    check(await this.db.rpc('wa_set_enabled', { p_on: on, p_url: on ? url : null }));
  }
  async waTest() {
    check(await this.db.rpc('wa_test'));
  }
  async pushState(deviceToken: string, orderToken: string | null) {
    return !!check(await this.db.rpc('push_state', { p_token: deviceToken, p_order_token: orderToken }));
  }
}

export { discountPercent };
