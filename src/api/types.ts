import type { TryOnAssetInput, TryOnAssetRow, TryOnEvent, TryOnOverview } from '../tryon/engine/assets';
import type { SalesReport } from '../domain/reports';
import type { AdminReturn, ReturnInfo, ReturnRequestInput, ReturnSettings, ReturnStatus } from '../domain/returns';
import type { AdminReview, ReviewInput, ReviewState, ReviewStatus, ReviewSummary } from '../domain/reviews';
import type { Invoice, InvoiceSettings } from '../domain/invoice';
import type { Courier, OrderNotification, TrackingKind } from '../domain/shipping';
import type { AdminOrder, OrderStatus, OrderSummary, OrderView, PaymentOptions, PaymentStatus, PlaceOrderInput, PlaceOrderResult } from '../domain/orders';
import type { CartItemIn, CheckoutSettings, Coupon, CouponInput, Quote } from '../domain/checkout';
import type { ProductInput, ProductStatus, Role, StockTxnType } from '../domain/rules';
import type { ThemeSetting } from '../theme/presets';

/** Public (customer) view of the catalogue: never contains costs, drafts or archived rows. */
export interface PublicCategory {
  id: string;
  slug: string;
  name: string;
  description: string;
  icon: string | null;
  image_url: string | null;
  display_order: number;
}
/** A shop banner as the website shows it (published, inside its dates, with a photo). */
export interface PublicBanner {
  id: string;
  title: string;
  subtitle: string;
  image_url: string;
  /** #/product/<site id> or #/shop/<category slug>, or none */
  link_url: string | null;
  display_order: number;
}
/** A banner as the admin edits it. */
export interface Banner {
  id: string;
  title: string;
  subtitle: string;
  image_url: string | null;
  link_url: string | null;
  status: 'draft' | 'published';
  starts_at: string | null;
  ends_at: string | null;
  display_order: number;
}
export type BannerInput = Omit<Banner, 'id'>;
export interface PublicCollection {
  id: string;
  slug: string;
  name: string;
  description: string;
  image_url: string | null;
  display_order: number;
  product_ids: string[];
}
export interface PublicImage {
  url: string;
  kind: string;
  alt: string;
  display_order: number;
}
export interface PublicProduct {
  id: string;
  legacy_id: string | null;
  sku: string;
  slug: string;
  name: string;
  category_slug: string;
  category_name: string;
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
  effective_price_minor: number;
  discount_percent: number;
  tax_rate_bp: number;
  video_url: string | null;
  is_featured: boolean;
  is_new_arrival: boolean;
  is_bestseller: boolean;
  made_to_order: boolean;
  model_look: string | null;
  model_box: { x: number; y: number; w: number; h: number } | null;
  available: number;
  stock_status: 'in_stock' | 'low_stock' | 'made_to_order' | 'out_of_stock';
  images: PublicImage[];
  related_ids: string[];
}
export interface PublicSettings {
  business_name: string;
  tagline: string;
  logo_url: string | null;
  theme: ThemeSetting;
  contact: Record<string, string>;
  social: Record<string, string>;
  intro_enabled: boolean;
  intro_duration_ms: number;
  /** show the count ("Only 2 left") when stock is low; false shows "In stock" */
  show_stock_count?: boolean;
}
export interface PublicPlacement {
  product_id: string;
  legacy_id: string | null;
  product_slug: string;
  slot: PlacementSlot;
  side: 'left' | 'right' | null;
  src: string;
  x: number; y: number; w: number; h: number;
  rotation: number; opacity: number; z: number; flip_x: boolean;
}
export interface ShowroomConfig {
  category_order: string[];
  hidden: string[];
  default_look?: string;
}
export interface PublicCatalogue {
  categories: PublicCategory[];
  collections: PublicCollection[];
  products: PublicProduct[];
  settings: PublicSettings;
  /** Part B: published studio model and its placements (null = use the bundled preview) */
  studio?: { pose: { image_url: string; medium_url: string | null; thumb_url: string | null; width: number; height: number; face: { x: number; y: number; w: number; h: number } | null }; placements: PublicPlacement[] } | null;
  /** Part B: published website text by key */
  content?: Record<string, string>;
  showroom?: ShowroomConfig | null;
  /** shop banners, in order (optional: an older backend has none) */
  banners?: PublicBanner[];
  fetchedAt: string;
}

// ------------------------------------------------------------------ admin
export interface StaffUser {
  id: string;
  email: string;
  full_name: string;
  role: Role | null;
  is_active: boolean;
}

export interface AdminCategory extends PublicCategory {
  is_active: boolean;
  product_count: number;
}
export interface AdminCollection extends PublicCollection {
  is_published: boolean;
}
export interface AdminProduct extends ProductInput {
  id: string;
  legacy_id: string | null;
  category_name: string;
  discount_percent: number;
  published_at: string | null;
  updated_at: string;
  created_at: string;
  on_hand: number;
  reserved: number;
  damaged: number;
  available: number;
  has_model_preview: boolean;
}

export interface ProductQuery {
  search?: string;
  status?: ProductStatus | 'all';
  category_id?: string | 'all';
  stock?: 'all' | 'low' | 'out';
  sort?: 'updated' | 'name' | 'price' | 'stock';
  dir?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}
export interface Page<T> {
  rows: T[];
  total: number;
}

export interface StockTxn {
  id: string;
  product_id: string;
  product_name: string;
  txn_type: StockTxnType;
  quantity: number;
  on_hand_after: number;
  reserved_after: number;
  reason: string;
  performed_by_email: string | null;
  created_at: string;
}

export interface AuditEntry {
  id: string;
  actor_email: string | null;
  action: string;
  entity: string;
  entity_id: string | null;
  old_value: unknown;
  new_value: unknown;
  created_at: string;
}

export interface DashboardMetrics {
  totalProducts: number;
  active: number;
  draft: number;
  inactive: number;
  archived: number;
  categories: number;
  collections: number;
  availableStock: number;
  lowStock: number;
  outOfStock: number;
  featured: number;
  missingImages: number;
  withoutModelPreview: number;
  byCategory: { name: string; count: number }[];
  recentProducts: { id: string; name: string; status: ProductStatus; updated_at: string }[];
  recentTransactions: StockTxn[];
}

export interface BrandSettings {
  business_name: string;
  tagline: string;
  theme: ThemeSetting;
}

// ------------------------------------------------------------------ Part B
export type MediaKind = 'product' | 'jewellery' | 'model' | 'showroom' | 'brand';
export interface MediaAsset {
  id: string;
  url: string;
  name: string;
  kind: MediaKind;
  alt: string;
  width: number | null;
  height: number | null;
  bytes: number | null;
  created_at: string;
}
export interface UploadMeta { name: string; kind: MediaKind; alt: string; width: number; height: number; type: string }

export type PlacementSlot = 'necklace' | 'earrings' | 'bangleLeft' | 'bangleRight' | 'bracelet' | 'ring' | 'tikka';
export interface ModelPose {
  id: string;
  model_id: string;
  slug: string;
  label: string;
  kind: 'clean' | 'look';
  image_url: string | null;
  medium_url: string | null;
  thumb_url: string | null;
  width: number;
  height: number;
  /** where the face is (centre and size, 0–1), found in the browser when the photo is chosen; frames the photo */
  face?: { x: number; y: number; w: number; h?: number } | null;
  status: 'draft' | 'published';
}
export interface BrandModel {
  id: string;
  name: string;
  description: string;
  is_active: boolean;
  is_default: boolean;
  usage_permission_confirmed: boolean;
  poses: ModelPose[];
}
export interface Placement {
  id: string;
  product_id: string;
  pose_id: string;
  slot: PlacementSlot;
  side: 'left' | 'right' | null;
  src: string;
  x: number; y: number; w: number; h: number;
  rotation: number; opacity: number; z: number; flip_x: boolean;
  status: 'draft' | 'published';
  version: number;
  updated_at: string;
}
export type PlacementInput = Omit<Placement, 'id' | 'status' | 'version' | 'updated_at'>;
export interface ContentEntry { key: string; title: string; body: string; status: 'draft' | 'published'; updated_at: string }
export interface ShowroomSettings { config: ShowroomConfig; intro_enabled: boolean; intro_duration_ms: number }

export type ApiErrorCode = 'forbidden' | 'invalid' | 'not_found' | 'conflict' | 'auth' | 'network' | 'unknown';
export class ApiError extends Error {
  readonly code: ApiErrorCode;
  readonly fields?: Record<string, string>;
  constructor(message: string, code: ApiErrorCode = 'unknown', fields?: Record<string, string>) {
    super(message);
    this.code = code;
    this.fields = fields;
  }
}

export interface Backend {
  readonly mode: 'demo' | 'supabase';
  // public
  loadCatalogue(): Promise<PublicCatalogue>;
  // auth
  signIn(email: string, password: string): Promise<StaffUser>;
  signOut(): Promise<void>;
  currentUser(): Promise<StaffUser | null>;
  requestPasswordReset(email: string): Promise<void>;
  /** Sets a new password for the signed-in user (after a reset link). */
  updatePassword(password: string): Promise<void>;
  onAuthChange(cb: (u: StaffUser | null) => void): () => void;
  // dashboard
  dashboard(): Promise<DashboardMetrics>;
  // products
  listProducts(q: ProductQuery): Promise<Page<AdminProduct>>;
  getProduct(id: string): Promise<AdminProduct>;
  saveProduct(input: ProductInput, id?: string): Promise<AdminProduct>;
  /** The SKU an unsaved product of this category would get (NECK-001 …). */
  nextSku(categoryId: string): Promise<string>;
  /** The signed-in staff member's access token, for the shop's own Worker (photo reading); null in the demo. */
  staffToken(): Promise<string | null>;
  duplicateProduct(id: string): Promise<AdminProduct>;
  /** How many order lines use this product (owner); 0 means it can be deleted for good. */
  productOrderCount(id: string): Promise<number>;
  /** Removes a product for good (owner only). Refused when the product is part of any order. */
  deleteProductPermanently(id: string): Promise<void>;
  /** Whether the shop shows "Only 2 left" for low stock (owner changes it). */
  getShowStockCount(): Promise<boolean>;
  setShowStockCount(show: boolean): Promise<void>;
  setStatus(ids: string[], status: ProductStatus): Promise<void>;
  setCategory(ids: string[], categoryId: string): Promise<void>;
  // categories & collections
  listCategories(): Promise<AdminCategory[]>;
  saveCategory(c: Omit<AdminCategory, 'id' | 'product_count'>, id?: string): Promise<void>;
  deleteCategory(id: string): Promise<void>;
  // shop banners
  listBanners(): Promise<Banner[]>;
  saveBanner(b: BannerInput, id?: string): Promise<void>;
  deleteBanner(id: string): Promise<void>;
  listCollections(): Promise<AdminCollection[]>;
  saveCollection(c: Omit<AdminCollection, 'id'>, id?: string): Promise<void>;
  deleteCollection(id: string): Promise<void>;
  // inventory
  adjustStock(productId: string, type: StockTxnType, quantity: number, reason: string): Promise<void>;
  listTransactions(productId?: string, limit?: number): Promise<StockTxn[]>;
  // users
  listUsers(): Promise<StaffUser[]>;
  setUserRole(userId: string, role: Role): Promise<void>;
  setUserActive(userId: string, active: boolean): Promise<void>;
  inviteUser(email: string, fullName: string, role: Role): Promise<void>;
  // audit & settings
  listAudit(page: number, pageSize: number, filter?: { action?: string }): Promise<Page<AuditEntry>>;
  getBrand(): Promise<BrandSettings>;
  saveBrand(b: BrandSettings): Promise<void>;
  // Part B: media library
  listMedia(kind?: MediaKind): Promise<MediaAsset[]>;
  uploadMedia(file: Blob, meta: UploadMeta): Promise<MediaAsset>;
  updateMedia(id: string, patch: { name?: string; alt?: string; kind?: MediaKind }): Promise<void>;
  deleteMedia(id: string): Promise<void>;
  // Part B: brand models and Placement Studio
  listModels(): Promise<BrandModel[]>;
  saveModel(m: Omit<BrandModel, 'id' | 'poses'>, id?: string): Promise<string>;
  savePose(p: Omit<ModelPose, 'id' | 'status'>, id?: string): Promise<string>;
  setPoseStatus(id: string, status: 'draft' | 'published'): Promise<void>;
  listPlacements(poseId: string): Promise<Placement[]>;
  savePlacement(p: PlacementInput, id?: string): Promise<string>;
  publishPlacement(id: string): Promise<void>;
  unpublishPlacement(id: string): Promise<void>;
  deletePlacement(id: string): Promise<void>;
  // Part B: website content and showroom
  listContent(): Promise<ContentEntry[]>;
  saveContent(key: string, body: string, status: 'draft' | 'published'): Promise<void>;
  getShowroom(): Promise<ShowroomSettings>;
  publishShowroom(s: ShowroomSettings): Promise<void>;
  // Part B: CSV import (all rows or none)
  importProducts(rows: ProductInput[]): Promise<number>;
  // Phase 4.2: checkout. Prices come from the database, never from the browser.
  /** items use database product ids */
  quoteCart(items: CartItemIn[], state?: string | null, coupon?: string | null): Promise<Quote>;
  getCheckoutSettings(): Promise<CheckoutSettings>;
  saveCheckoutSettings(s: CheckoutSettings): Promise<void>;
  // Phase 4.3: orders
  placeOrder(input: PlaceOrderInput): Promise<PlaceOrderResult>;
  /** by the order's secret link; null when it does not exist */
  getOrder(token: string): Promise<OrderView | null>;
  /** the signed-in customer's own orders */
  listMyOrders(): Promise<OrderSummary[]>;
  listOrders(q: OrderQuery): Promise<Page<AdminOrderRow>>;
  getAdminOrder(id: string): Promise<AdminOrder>;
  setOrderStatus(id: string, to: OrderStatus, note: string): Promise<void>;
  // Phase 4.4: cash on delivery and manual UPI
  getPaymentOptions(): Promise<PaymentOptions>;
  /** the shopper's "I have paid" (reference, optional screenshot): the order waits for the owner to check the account */
  submitPaymentProof(token: string, reference: string, screenshot: Blob | null): Promise<void>;
  /** owner only, after checking the money is in the business account */
  confirmPayment(orderId: string, reference: string, checkedAccount: boolean, note: string): Promise<void>;
  rejectPayment(orderId: string, reason: string): Promise<void>;
  /** short-lived link to a private payment screenshot (staff only) */
  paymentProofUrl(path: string): Promise<string>;
  // Phase 4.6: shipping and customer messages
  listCouriers(): Promise<Courier[]>;
  saveCourier(c: CourierInput, id?: string): Promise<void>;
  /** packed → shipped with courier details, or correct them later */
  saveShipment(orderId: string, courierId: string, tracking: string, expected: string | null, note: string): Promise<void>;
  addTrackingUpdate(orderId: string, kind: TrackingKind, note: string): Promise<void>;
  listMessages(q: { status: 'queued' | 'all'; page: number; pageSize: number }): Promise<Page<MessageRow>>;
  markMessageSent(id: string, via: 'email' | 'whatsapp' | 'other'): Promise<void>;
  // Phase 4.7a: coupons (owner)
  listCoupons(): Promise<Coupon[]>;
  saveCoupon(c: CouponInput, id?: string): Promise<void>;
  // Phase 4.7b: invoices
  getInvoiceSettings(): Promise<InvoiceSettings>;
  saveInvoiceSettings(s: InvoiceSettings): Promise<void>;
  /** owner only, once the order is paid; issuing again returns the same invoice */
  issueInvoice(orderNumber: string): Promise<{ number: string; token: string }>;
  /** by the order's secret link */
  getInvoice(token: string): Promise<Invoice | null>;
  // Phase 4.7c: reviews (product ids are database ids)
  getReviews(productId: string): Promise<ReviewSummary>;
  getReviewState(productId: string): Promise<ReviewState>;
  submitReview(productId: string, r: ReviewInput): Promise<void>;
  listReviews(status: ReviewStatus): Promise<AdminReview[]>;
  moderateReview(id: string, status: 'published' | 'rejected', reason?: string): Promise<void>;
  // Phase 4.7d: returns
  getReturnSettings(): Promise<ReturnSettings>;
  saveReturnSettings(s: ReturnSettings): Promise<void>;
  /** by the order's secret link */
  getReturnInfo(token: string): Promise<ReturnInfo | null>;
  requestReturn(token: string, r: ReturnRequestInput): Promise<void>;
  listReturns(status: ReturnStatus | 'all'): Promise<AdminReturn[]>;
  decideReturn(id: string, approve: boolean, note: string): Promise<void>;
  receiveReturn(id: string): Promise<void>;
  /** owner only, after the refund has been sent outside the website */
  recordRefund(id: string, amountMinor: number, reference: string, checked: boolean): Promise<void>;
  closeReturn(id: string, note: string): Promise<void>;
  // Phase 4.8: reports (dates are IST calendar days, YYYY-MM-DD)
  salesReport(from: string, to: string): Promise<SalesReport>;
  // Phase 5.3: try-on assets (product ids are database ids) and anonymous usage counts
  /** published assets of pieces on sale (public); with `all`, drafts too (staff) */
  listTryOnAssets(all?: boolean): Promise<TryOnAssetRow[]>;
  saveTryOnAsset(a: TryOnAssetInput, id?: string): Promise<void>;
  deleteTryOnAsset(id: string): Promise<void>;
  /** fire-and-forget counter; never blocks try-on */
  countTryOn(event: TryOnEvent, mode: 'model' | 'photo' | 'camera', productId?: string | null): Promise<void>;
  tryOnOverview(days: number): Promise<TryOnOverview>;
  // Push notifications (Firebase Cloud Messaging), opt-in: per order (secret link) or staff new-order alerts
  pushSubscribeOrder(deviceToken: string, orderToken: string): Promise<void>;
  pushSubscribeStaff(deviceToken: string): Promise<void>;
  pushUnsubscribe(deviceToken: string, orderToken: string | null): Promise<void>;
  pushState(deviceToken: string, orderToken: string | null): Promise<boolean>;
  // Order emails (sent automatically through the store's SMTP mailbox once set up)
  emailStatus(): Promise<EmailStatus>;
  /** owner only: queues a test email to their own sign-in address; returns that address */
  emailTest(): Promise<string>;
  // WhatsApp alerts to the owner (official Cloud API, charged per message by Meta)
  waStatus(): Promise<EmailStatus>;
  /** owner only */
  waSetEnabled(on: boolean): Promise<void>;
  /** owner only: queues a test alert to the owner's WhatsApp */
  waTest(): Promise<void>;
}

export interface EmailStatus { enabled: boolean; queued: number; failed: number; last_error: string | null }

export type CourierInput = Pick<Courier, 'name' | 'tracking_url_template' | 'needs_tracking_number' | 'is_active' | 'display_order'>;
export interface MessageRow extends OrderNotification { order_id: string; order_number: string; to_email: string; to_phone: string }

export interface OrderQuery { status?: OrderStatus | 'open'; search?: string; page: number; pageSize: number }
export interface AdminOrderRow {
  id: string; order_number: string; placed_at: string; contact_name: string; contact_email: string;
  total_minor: number; status: OrderStatus; payment_status: PaymentStatus; items: number;
}
