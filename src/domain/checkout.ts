/**
 * Phase 4.2: pricing a bag on the server's side.
 *
 * The browser never decides a price. It sends product ids and quantities; the
 * database function `quote_cart` (supabase/migrations/20261217000200_checkout.sql)
 * and the demo backend both run these same rules against the current catalogue.
 * The two are tested with the same cases (checkout.test.ts / checkout.db.test.ts).
 */

/** Set by the owner in Admin > Checkout. Nothing is assumed: shipping and tax stay unset until the owner fills them in. */
export interface CheckoutSettings {
  /** Online ordering is open. Off until the owner turns it on. */
  checkout_enabled: boolean;
  /** Delivery charge per order in paise; null = not set yet (checkout stays closed). */
  shipping_fee_minor: number | null;
  /** Free delivery when the bag reaches this amount (paise); null = never free. */
  free_shipping_above_minor: number | null;
  /** States delivered to. Empty = all of India. */
  ship_states: string[];
  /** The business is registered for GST. Tax lines only appear when this is on. */
  gst_registered: boolean;
  /** Shown prices already include GST (otherwise GST is added at checkout). */
  prices_include_tax: boolean;
  /** Smallest order accepted, in paise. */
  min_order_minor: number;
  /** Order numbers look like PREFIX-2026-000001. */
  order_prefix: string;
  /** How long an unpaid order holds its pieces. */
  reservation_minutes: number;
  /** Cash on delivery (paid only when the cash is collected). */
  cod_enabled: boolean;
  /** Largest order accepted for cash on delivery (paise); null = no limit. */
  cod_max_order_minor: number | null;
  /** Manual UPI: the shopper pays the business UPI ID; the owner checks the account before marking paid. */
  upi_enabled: boolean;
  upi_id: string | null;
  upi_payee_name: string | null;
  /** website address used for order links in customer messages */
  site_url: string | null;
}

export const DEFAULT_CHECKOUT: CheckoutSettings = {
  checkout_enabled: false,
  shipping_fee_minor: null,
  free_shipping_above_minor: null,
  ship_states: [],
  gst_registered: false,
  prices_include_tax: true,
  min_order_minor: 0,
  order_prefix: 'ORD',
  reservation_minutes: 30,
  cod_enabled: false,
  cod_max_order_minor: null,
  upi_enabled: false,
  upi_id: null,
  upi_payee_name: null,
  site_url: null,
};
export const UPI_ID_RE = /^[a-zA-Z0-9._-]{2,255}@[a-zA-Z0-9]{2,64}$/;

export const MAX_QTY = 9;
export const MAX_LINES = 30;

export interface CartItemIn {
  product_id: string;
  quantity: number;
  /** The price the shopper saw, so a change can be pointed out. Never used to price. */
  seen_price_minor?: number | null;
}

/** What pricing needs to know about a published product. */
export interface PricedProduct {
  id: string;
  name: string;
  sku: string;
  effective_price_minor: number;
  tax_rate_bp: number;
  available: number;
  made_to_order: boolean;
  /** for coupons limited to some categories */
  category?: string | null;
}

export type LineProblem = 'unavailable' | 'out_of_stock' | 'not_enough_stock' | 'bad_quantity' | 'price_changed';
export type QuoteProblem = 'empty' | 'too_many_lines' | 'line_problems' | 'ordering_closed' | 'shipping_not_set' | 'state_not_served' | 'below_minimum';

export interface QuoteLine {
  product_id: string;
  name: string;
  sku: string;
  unit_price_minor: number;
  quantity: number;
  line_total_minor: number;
  available: number;
  problem: LineProblem | null;
  /** The price the shopper saw, when it differs from today's price. */
  previous_price_minor: number | null;
}

export interface Quote {
  lines: QuoteLine[];
  subtotal_minor: number;
  /** coupon discount (0 without a coupon) */
  discount_minor: number;
  /** the coupon the shopper entered, and why it did not apply if it did not */
  coupon: { code: string; discount_minor: number; problem: CouponProblem | null } | null;
  /** null when the owner has not set delivery charges yet */
  shipping_minor: number | null;
  /** GST: null when the business is not registered for GST */
  tax_minor: number | null;
  /** true: tax_minor is already inside the prices; false: it is added to the total */
  tax_included: boolean;
  total_minor: number;
  problems: QuoteProblem[];
  can_checkout: boolean;
}

/** Same rounding as PostgreSQL round() on positive numbers. */
const roundDiv = (n: number, d: number) => Math.floor((2 * n + d) / (2 * d));

/** A coupon as the backend found it, with how often it has been used on orders that were not cancelled. */
export interface CouponForQuote {
  code: string;
  kind: 'percent' | 'fixed';
  /** percent: 1–90; fixed: paise */
  value: number;
  min_order_minor: number;
  max_discount_minor: number | null;
  starts_at: string | null;
  ends_at: string | null;
  usage_limit: number | null;
  used: number;
  /** category slugs; empty = every category */
  categories: string[];
  is_active: boolean;
}
export type CouponProblem = 'invalid' | 'not_started' | 'expired' | 'used_up' | 'not_eligible' | 'min_order';
export const COUPON_PROBLEM_TEXT: Record<CouponProblem, string> = {
  invalid: 'This code is not valid.',
  not_started: 'This code is not active yet.',
  expired: 'This code has expired.',
  used_up: 'This code has been fully used.',
  not_eligible: 'This code does not apply to the pieces in your bag.',
  min_order: 'Add more to your bag to use this code.',
};

export function quoteCart(
  items: CartItemIn[], find: (id: string) => PricedProduct | undefined, s: CheckoutSettings, state?: string | null,
  coupon?: { code: string; found: CouponForQuote | null } | null, nowIso = new Date().toISOString(),
): Quote {
  const problems: QuoteProblem[] = [];
  if (items.length > MAX_LINES) problems.push('too_many_lines');

  // the same piece twice (alone and inside a look) is one line
  const merged = new Map<string, CartItemIn>();
  for (const it of items.slice(0, MAX_LINES)) {
    const q = Number.isInteger(it.quantity) ? it.quantity : NaN;
    const prev = merged.get(it.product_id);
    merged.set(it.product_id, { product_id: it.product_id, quantity: (prev?.quantity ?? 0) + q, seen_price_minor: it.seen_price_minor ?? prev?.seen_price_minor ?? null });
  }

  const lines: QuoteLine[] = [];
  const priced: { total: number; rate: number; category: string | null }[] = [];
  let subtotal = 0;
  for (const it of merged.values()) {
    const p = find(it.product_id);
    if (!p) {
      lines.push({ product_id: it.product_id, name: '', sku: '', unit_price_minor: 0, quantity: it.quantity || 0, line_total_minor: 0, available: 0, problem: 'unavailable', previous_price_minor: null });
      priced.push({ total: 0, rate: 0, category: null });
      continue;
    }
    const qtyOk = Number.isInteger(it.quantity) && it.quantity >= 1 && it.quantity <= MAX_QTY;
    const quantity = qtyOk ? it.quantity : 0;
    const unit = p.effective_price_minor;
    const total = unit * quantity;
    let problem: LineProblem | null = null;
    if (!qtyOk) problem = 'bad_quantity';
    else if (!p.made_to_order && p.available <= 0) problem = 'out_of_stock';
    else if (!p.made_to_order && quantity > p.available) problem = 'not_enough_stock';
    else if (it.seen_price_minor != null && it.seen_price_minor !== unit) problem = 'price_changed';
    lines.push({
      product_id: p.id, name: p.name, sku: p.sku, unit_price_minor: unit, quantity, line_total_minor: total, available: Math.max(0, p.available), problem,
      previous_price_minor: it.seen_price_minor != null && it.seen_price_minor !== unit ? it.seen_price_minor : null,
    });
    priced.push({ total, rate: p.tax_rate_bp, category: p.category ?? null });
    subtotal += total;
  }

  // coupon: checked and worked out here, never in the browser
  let discount = 0;
  let couponOut: Quote['coupon'] = null;
  if (coupon && coupon.code) {
    const c = coupon.found;
    const eligible = priced.map((l) => (c && (!c.categories.length || (l.category && c.categories.includes(l.category))) ? l.total : 0));
    const eligibleSubtotal = eligible.reduce((a, b) => a + b, 0);
    let problem: CouponProblem | null = null;
    if (!c || !c.is_active) problem = 'invalid';
    else if (c.starts_at && nowIso < c.starts_at) problem = 'not_started';
    else if (c.ends_at && nowIso > c.ends_at) problem = 'expired';
    else if (c.usage_limit != null && c.used >= c.usage_limit) problem = 'used_up';
    else if (eligibleSubtotal === 0) problem = 'not_eligible';
    else if (subtotal < c.min_order_minor) problem = 'min_order';
    if (c && !problem) {
      discount = c.kind === 'percent' ? Math.floor((eligibleSubtotal * c.value) / 100) : Math.min(c.value, eligibleSubtotal);
      if (c.kind === 'percent' && c.max_discount_minor != null) discount = Math.min(discount, c.max_discount_minor);
      // spread the discount over the eligible pieces (for GST on the discounted value)
      let left = discount;
      const lastIdx = eligible.reduce((last, v, i) => (v > 0 ? i : last), -1);
      eligible.forEach((v, i) => {
        if (!v) return;
        const share = i === lastIdx ? left : Math.floor((discount * v) / eligibleSubtotal);
        priced[i].total -= share;
        left -= share;
      });
    }
    couponOut = { code: c ? c.code : coupon.code.toUpperCase(), discount_minor: discount, problem };
  }

  let taxIncluded = 0;
  let taxAdded = 0;
  if (s.gst_registered) {
    for (const l of priced) {
      if (s.prices_include_tax) taxIncluded += roundDiv(l.total * l.rate, 10000 + l.rate);
      else taxAdded += roundDiv(l.total * l.rate, 10000);
    }
  }
  const afterDiscount = subtotal - discount;

  if (!lines.length) problems.push('empty');
  if (lines.some((l) => l.problem)) problems.push('line_problems');
  if (!s.checkout_enabled) problems.push('ordering_closed');

  let shipping: number | null = null;
  if (s.shipping_fee_minor == null) problems.push('shipping_not_set');
  else shipping = s.free_shipping_above_minor != null && afterDiscount >= s.free_shipping_above_minor ? 0 : s.shipping_fee_minor;

  if (state && s.ship_states.length && !s.ship_states.includes(state)) problems.push('state_not_served');
  if (lines.length && afterDiscount < s.min_order_minor) problems.push('below_minimum');

  const tax = s.gst_registered ? (s.prices_include_tax ? taxIncluded : taxAdded) : null;
  return {
    lines,
    subtotal_minor: subtotal,
    discount_minor: discount,
    coupon: couponOut,
    shipping_minor: shipping,
    tax_minor: tax,
    tax_included: s.gst_registered && s.prices_include_tax,
    total_minor: afterDiscount + (shipping ?? 0) + (s.gst_registered && !s.prices_include_tax ? taxAdded : 0),
    problems,
    can_checkout: problems.length === 0,
  };
}

/** Plain words for the shopper. */
export const LINE_PROBLEM_TEXT: Record<LineProblem, string> = {
  unavailable: 'This piece is no longer available.',
  out_of_stock: 'Out of stock.',
  not_enough_stock: 'Not enough pieces in stock for this quantity.',
  bad_quantity: `Choose a quantity from 1 to ${MAX_QTY}.`,
  price_changed: 'The price has changed since you added it.',
};
export const QUOTE_PROBLEM_TEXT: Record<QuoteProblem, string> = {
  empty: 'Your bag is empty.',
  too_many_lines: `Up to ${MAX_LINES} different pieces per order.`,
  line_problems: 'Please check the pieces marked below.',
  ordering_closed: 'Online ordering is not open yet. You can still enquire with the store.',
  shipping_not_set: 'Delivery charges are not set up yet.',
  state_not_served: 'The store does not deliver to this state yet.',
  below_minimum: 'The bag is below the smallest order amount.',
};

/** Validates owner input for the settings page. */
export function validateCheckoutSettings(s: CheckoutSettings): Record<string, string> {
  const e: Record<string, string> = {};
  const money = (v: number | null) => v == null || (Number.isInteger(v) && v >= 0 && v <= 10_000_000_00);
  if (!money(s.shipping_fee_minor)) e.shipping_fee_minor = 'Enter an amount from ₹0';
  if (!money(s.free_shipping_above_minor)) e.free_shipping_above_minor = 'Enter an amount from ₹0, or leave empty';
  if (!money(s.min_order_minor)) e.min_order_minor = 'Enter an amount from ₹0';
  if (s.checkout_enabled && s.shipping_fee_minor == null) e.checkout_enabled = 'Set the delivery charge first (₹0 for free delivery)';
  if (s.upi_enabled && !(s.upi_id && UPI_ID_RE.test(s.upi_id))) e.upi_id = 'Enter your UPI ID, e.g. shopname@okhdfcbank';
  else if (s.upi_id && !UPI_ID_RE.test(s.upi_id)) e.upi_id = 'This does not look like a UPI ID';
  if (s.upi_payee_name && (s.upi_payee_name.trim().length > 60 || /[<>&]/.test(s.upi_payee_name))) e.upi_payee_name = 'Up to 60 characters, no < > &';
  if (s.cod_max_order_minor != null && !(Number.isInteger(s.cod_max_order_minor) && s.cod_max_order_minor > 0)) e.cod_max_order_minor = 'Enter an amount above ₹0, or leave empty';
  if (s.checkout_enabled && !s.cod_enabled && !s.upi_enabled) e.checkout_enabled = e.checkout_enabled ?? 'Turn on at least one way to pay first';
  if (s.site_url && !/^https:\/\/[A-Za-z0-9.-]+(\/[^\s<>"]*)?$/.test(s.site_url)) e.site_url = 'Use the full https:// address of your website';
  if (!/^[A-Z]{2,5}$/.test(s.order_prefix)) e.order_prefix = 'Use 2 to 5 capital letters, e.g. EL';
  if (!Number.isInteger(s.reservation_minutes) || s.reservation_minutes < 5 || s.reservation_minutes > 1440) e.reservation_minutes = 'Between 5 and 1440 minutes';
  return e;
}

/** What the owner edits in Admin › Coupons. Amounts in paise. */
export interface Coupon {
  id: string;
  code: string;
  description: string;
  kind: 'percent' | 'fixed';
  value: number;
  min_order_minor: number;
  max_discount_minor: number | null;
  starts_at: string | null;
  ends_at: string | null;
  usage_limit: number | null;
  per_customer_limit: number | null;
  category_slugs: string[];
  is_active: boolean;
  /** uses on orders that were not cancelled */
  used: number;
}
export type CouponInput = Omit<Coupon, 'id' | 'used'>;
export const COUPON_CODE_RE = /^[A-Z0-9]{3,20}$/;

export function validateCoupon(c: CouponInput): Record<string, string> {
  const e: Record<string, string> = {};
  if (!COUPON_CODE_RE.test(c.code)) e.code = '3 to 20 capital letters or numbers';
  if (c.description.length > 200 || /[<>]/.test(c.description)) e.description = 'Up to 200 characters, no < >';
  if (!Number.isInteger(c.value) || c.value <= 0) e.value = 'Enter the discount';
  else if (c.kind === 'percent' && c.value > 90) e.value = 'Up to 90%';
  if (!Number.isInteger(c.min_order_minor) || c.min_order_minor < 0) e.min_order_minor = 'Enter an amount from ₹0';
  if (c.max_discount_minor != null && (!Number.isInteger(c.max_discount_minor) || c.max_discount_minor <= 0)) e.max_discount_minor = 'Enter an amount above ₹0, or leave empty';
  if (c.usage_limit != null && (!Number.isInteger(c.usage_limit) || c.usage_limit <= 0)) e.usage_limit = 'A whole number above 0, or leave empty';
  if (c.per_customer_limit != null && (!Number.isInteger(c.per_customer_limit) || c.per_customer_limit <= 0)) e.per_customer_limit = 'A whole number above 0, or leave empty';
  if (c.starts_at && c.ends_at && c.ends_at <= c.starts_at) e.ends_at = 'Must be after the start';
  return e;
}
