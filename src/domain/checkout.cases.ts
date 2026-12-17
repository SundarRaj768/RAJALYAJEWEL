/**
 * Shared test cases: the TypeScript rules (checkout.test.ts) and the database
 * function quote_cart (supabase/tests/checkout.test.ts) must give the same answers.
 */
import { DEFAULT_CHECKOUT } from './checkout';
import type { CartItemIn, CheckoutSettings, CouponForQuote, PricedProduct } from './checkout';

export const FIXTURE: Record<'ring' | 'necklace' | 'bespoke' | 'soldout', Omit<PricedProduct, 'id'>> = {
  ring: { name: 'Test Ring', sku: 'TEST-RING', effective_price_minor: 1_250_000, tax_rate_bp: 300, available: 2, made_to_order: false },
  necklace: { name: 'Test Necklace', sku: 'TEST-NECK', effective_price_minor: 4_999_900, tax_rate_bp: 300, available: 5, made_to_order: false },
  bespoke: { name: 'Test Bespoke Set', sku: 'TEST-BESP', effective_price_minor: 9_000_000, tax_rate_bp: 300, available: 0, made_to_order: true },
  soldout: { name: 'Test Sold Out', sku: 'TEST-SOLD', effective_price_minor: 300_000, tax_rate_bp: 300, available: 0, made_to_order: false },
};
export type Key = keyof typeof FIXTURE;

const open: CheckoutSettings = { ...DEFAULT_CHECKOUT, checkout_enabled: true, shipping_fee_minor: 15_000, cod_enabled: true };

/** A coupon to create for a case. category 'fixture' = the test products' category, 'other' = a category with none of them. */
export interface CaseCoupon {
  code: string;
  create?: Omit<CouponForQuote, 'code' | 'used' | 'categories' | 'is_active'> & { category?: 'fixture' | 'other'; is_active?: boolean };
}
export interface Case {
  name: string;
  items: (Omit<CartItemIn, 'product_id'> & { key: Key | 'missing' })[];
  settings: CheckoutSettings;
  state?: string;
  coupon?: CaseCoupon;
}
const DAY = 86_400_000;
const future = () => new Date(Date.now() + 30 * DAY).toISOString();
const past = () => new Date(Date.now() - 2 * DAY).toISOString();
const base = { min_order_minor: 0, max_discount_minor: null, starts_at: null, ends_at: null, usage_limit: null };

export const CASES: Case[] = [
  { name: 'empty bag', items: [], settings: open },
  { name: 'one piece, store closed and no delivery charge (defaults)', items: [{ key: 'ring', quantity: 1 }], settings: DEFAULT_CHECKOUT },
  { name: 'ready to order', items: [{ key: 'ring', quantity: 2 }, { key: 'necklace', quantity: 1 }], settings: open },
  { name: 'free delivery above a threshold', items: [{ key: 'necklace', quantity: 1 }], settings: { ...open, free_shipping_above_minor: 4_000_000 } },
  { name: 'more than in stock', items: [{ key: 'ring', quantity: 3 }], settings: open },
  { name: 'out of stock', items: [{ key: 'soldout', quantity: 1 }], settings: open },
  { name: 'made to order with no stock is fine', items: [{ key: 'bespoke', quantity: 2 }], settings: open },
  { name: 'the same piece twice is merged', items: [{ key: 'ring', quantity: 1 }, { key: 'ring', quantity: 1 }], settings: open },
  { name: 'merged quantity over stock', items: [{ key: 'ring', quantity: 2 }, { key: 'ring', quantity: 1 }], settings: open },
  { name: 'quantity 0', items: [{ key: 'ring', quantity: 0 }], settings: open },
  { name: 'quantity 10', items: [{ key: 'necklace', quantity: 10 }], settings: open },
  { name: 'unknown product', items: [{ key: 'missing', quantity: 1 }], settings: open },
  { name: 'browser price is ignored, change is flagged', items: [{ key: 'ring', quantity: 1, seen_price_minor: 100 }], settings: open },
  { name: 'browser price matches', items: [{ key: 'ring', quantity: 1, seen_price_minor: 1_250_000 }], settings: open },
  { name: 'GST included in prices', items: [{ key: 'ring', quantity: 1 }, { key: 'necklace', quantity: 1 }], settings: { ...open, gst_registered: true, prices_include_tax: true } },
  { name: 'GST added on top', items: [{ key: 'ring', quantity: 1 }], settings: { ...open, gst_registered: true, prices_include_tax: false } },
  { name: 'state not served', items: [{ key: 'ring', quantity: 1 }], settings: { ...open, ship_states: ['Tamil Nadu', 'Kerala'] }, state: 'Delhi' },
  { name: 'state served', items: [{ key: 'ring', quantity: 1 }], settings: { ...open, ship_states: ['Tamil Nadu', 'Kerala'] }, state: 'Tamil Nadu' },
  { name: 'below the smallest order', items: [{ key: 'ring', quantity: 1 }], settings: { ...open, min_order_minor: 2_000_000 } },
  // coupons (Phase 4.7)
  { name: 'coupon: 10% off', items: [{ key: 'ring', quantity: 1 }, { key: 'necklace', quantity: 1 }], settings: open,
    coupon: { code: 'TEN', create: { ...base, kind: 'percent', value: 10, ends_at: future() } } },
  { name: 'coupon: percent off with a cap', items: [{ key: 'necklace', quantity: 2 }], settings: open,
    coupon: { code: 'CAPPED', create: { ...base, kind: 'percent', value: 20, max_discount_minor: 500_000 } } },
  { name: 'coupon: fixed amount below its minimum order', items: [{ key: 'ring', quantity: 1 }], settings: open,
    coupon: { code: 'BIG1000', create: { ...base, kind: 'fixed', value: 100_000, min_order_minor: 2_000_000 } } },
  { name: 'coupon: fixed amount', items: [{ key: 'ring', quantity: 2 }], settings: open,
    coupon: { code: 'FLAT1000', create: { ...base, kind: 'fixed', value: 100_000 } } },
  { name: 'coupon: expired', items: [{ key: 'ring', quantity: 1 }], settings: open,
    coupon: { code: 'OLD', create: { ...base, kind: 'percent', value: 10, ends_at: past() } } },
  { name: 'coupon: not started', items: [{ key: 'ring', quantity: 1 }], settings: open,
    coupon: { code: 'SOON', create: { ...base, kind: 'percent', value: 10, starts_at: future() } } },
  { name: 'coupon: switched off', items: [{ key: 'ring', quantity: 1 }], settings: open,
    coupon: { code: 'OFF', create: { ...base, kind: 'percent', value: 10, is_active: false } } },
  { name: 'coupon: unknown code', items: [{ key: 'ring', quantity: 1 }], settings: open, coupon: { code: 'NOSUCH' } },
  { name: 'coupon: for other categories only', items: [{ key: 'ring', quantity: 1 }], settings: open,
    coupon: { code: 'OTHERCAT', create: { ...base, kind: 'percent', value: 10, category: 'other' } } },
  { name: 'coupon: for this category', items: [{ key: 'ring', quantity: 1 }], settings: open,
    coupon: { code: 'THISCAT', create: { ...base, kind: 'percent', value: 15, category: 'fixture' } } },
  { name: 'coupon: lowers free-delivery total and GST', items: [{ key: 'ring', quantity: 1 }, { key: 'necklace', quantity: 1 }],
    settings: { ...open, gst_registered: true, prices_include_tax: true, free_shipping_above_minor: 6_000_000 },
    coupon: { code: 'GST10', create: { ...base, kind: 'percent', value: 10 } } },
  { name: 'coupon: with GST added on top', items: [{ key: 'ring', quantity: 1 }, { key: 'necklace', quantity: 1 }],
    settings: { ...open, gst_registered: true, prices_include_tax: false },
    coupon: { code: 'ADD7', create: { ...base, kind: 'percent', value: 7 } } },
];

/** Turns a case's coupon into what the pricing rules receive (TypeScript side). */
export function caseCoupon(c: CaseCoupon | undefined, fixtureCategory: string): { code: string; found: CouponForQuote | null } | null {
  if (!c) return null;
  if (!c.create) return { code: c.code, found: null };
  const { category, is_active, ...rest } = c.create;
  return { code: c.code, found: { ...rest, code: c.code, used: 0, is_active: is_active ?? true, categories: category === 'fixture' ? [fixtureCategory] : category === 'other' ? ['no-such-category'] : [] } };
}
