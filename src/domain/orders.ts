/**
 * Phase 4.3: orders. Shared by the demo backend and the admin screens; the database
 * (supabase/migrations/20261217000300_orders.sql) enforces the same rules.
 */
import { PHONE_RE } from '../api/customer';
import type { AddressInput } from '../api/customer';
import type { Quote } from './checkout';
import type { OrderNotification, Shipment } from './shipping';

export type OrderStatus = 'pending_payment' | 'confirmed' | 'packed' | 'shipped' | 'delivered' | 'cancelled';
export type PaymentStatus = 'unpaid' | 'pending_verification' | 'paid' | 'refunded' | 'failed';
export type PaymentMethod = 'cod' | 'upi_manual' | 'razorpay';
export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = { cod: 'Cash on delivery', upi_manual: 'UPI', razorpay: 'Online payment' };
/** A UPI transaction reference (UTR) as typed by the shopper or the owner. Never proof by itself. */
export const PAYMENT_REF_RE = /^[A-Za-z0-9-]{6,40}$/;

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  pending_payment: 'Waiting for payment',
  confirmed: 'Confirmed',
  packed: 'Packed',
  shipped: 'Shipped',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};
export const PAYMENT_STATUS_LABEL: Record<PaymentStatus, string> = {
  unpaid: 'Not paid',
  pending_verification: 'Payment being checked by the store',
  paid: 'Paid',
  refunded: 'Refunded',
  failed: 'Payment failed',
};

/** Which status may follow which. Returns and refunds come in Phase 4.7. */
export const NEXT_STATUS: Record<OrderStatus, OrderStatus[]> = {
  pending_payment: ['confirmed', 'cancelled'],
  confirmed: ['packed', 'cancelled'],
  packed: ['shipped', 'cancelled'],
  shipped: ['delivered'],
  delivered: [],
  cancelled: [],
};
export const canMove = (from: OrderStatus, to: OrderStatus) => NEXT_STATUS[from].includes(to);

/** EL-2026-000001 style: the owner's prefix, the year in India, a running number. */
export function formatOrderNumber(prefix: string, year: number, n: number) {
  return `${prefix}-${year}-${String(n).padStart(6, '0')}`;
}
/** Calendar year in India (IST), which is what the business reports on. */
export const istYear = (d = new Date()) => Number(new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', year: 'numeric' }).format(d));
export const istDateTime = (iso: string) =>
  new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(iso));

export const ORDER_PREFIX_RE = /^[A-Z]{2,5}$/;
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface OrderContact { full_name: string; email: string; phone: string }
export function validateContact(c: OrderContact): Record<string, string> {
  const e: Record<string, string> = {};
  if (!c.full_name.trim() || c.full_name.length > 120 || /[<>]/.test(c.full_name)) e.full_name = 'Enter your name';
  if (!EMAIL_RE.test(c.email.trim()) || c.email.length > 200) e.email = 'Enter a valid email';
  if (!PHONE_RE.test(c.phone.trim())) e.phone = 'Enter a 10-digit mobile number';
  return e;
}

export interface PlaceOrderInput {
  /** database product ids and quantities, priced again by the backend */
  items: { product_id: string; quantity: number }[];
  /** ignored for signed-in customers' email (taken from their login) */
  contact: OrderContact;
  address: AddressInput;
  /** the total the shopper was shown; the order is refused if the backend's total differs */
  expected_total_minor: number;
  /** one per checkout visit, so a double tap never makes two orders */
  idempotency_key: string;
  payment_method: 'cod' | 'upi_manual';
  /** one-time bot-check pass (live site only) */
  human?: string | null;
  coupon_code?: string | null;
}
export type PlaceOrderRefusal = 'quote' | 'total_changed' | 'stock_changed' | 'invalid' | 'too_many_pending' | 'payment' | 'coupon';
export interface PaymentOptions { cod_enabled: boolean; cod_max_order_minor: number | null; upi_enabled: boolean; /** the store's smallest order (paise); 0 = none */ min_order_minor?: number }
export type PlaceOrderResult =
  | { ok: true; order_number: string; token: string }
  | { ok: false; reason: PlaceOrderRefusal; message: string; quote?: Quote; fields?: Record<string, string> };

export interface OrderItem { product_id: string | null; sku: string; name: string; unit_price_minor: number; quantity: number; line_total_minor: number }
export interface OrderEvent { at: string; kind: 'placed' | 'status' | 'note' | 'expired' | 'payment' | 'shipping'; to_status: OrderStatus | null; note: string }
export interface OrderView {
  order_number: string;
  token: string;
  status: OrderStatus;
  payment_status: PaymentStatus;
  payment_method: PaymentMethod | null;
  payment_reference: string | null;
  payment_submitted_at: string | null;
  paid_at: string | null;
  payment_note: string;
  /** where to send a UPI payment, only while it is due */
  pay_to: { upi_id: string; payee_name: string } | null;
  placed_at: string;
  reservation_expires_at: string | null;
  contact: OrderContact;
  address: AddressInput;
  items: OrderItem[];
  subtotal_minor: number;
  discount_minor: number;
  coupon_code: string | null;
  shipping_minor: number;
  tax_minor: number | null;
  tax_included: boolean;
  total_minor: number;
  events: OrderEvent[];
  /** courier details once shipped */
  shipment: Shipment | null;
}
export interface OrderSummary { order_number: string; token: string; status: OrderStatus; payment_status: PaymentStatus; placed_at: string; total_minor: number; items: number }
/** What staff see: the customer view plus the internal id and every event. */
export interface AdminOrder extends OrderView { id: string; user_id: string | null; cancel_reason: string; payment_proof_path: string | null; notifications: OrderNotification[] }

/** upi://pay link that opens the shopper's UPI app with the amount and order number filled in. */
export function upiLink(payTo: { upi_id: string; payee_name: string }, amountMinor: number, orderNumber: string) {
  // %20 for spaces: some UPI apps show a "+" literally ("Order+ORD-…")
  const q = Object.entries({ pa: payTo.upi_id, pn: payTo.payee_name || payTo.upi_id, am: (amountMinor / 100).toFixed(2), cu: 'INR', tn: `Order ${orderNumber}` })
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  return `upi://pay?${q}`;
}

/**
 * The same payment opened in a named app. On iPhone "upi://" goes to whichever app claimed it (often WhatsApp),
 * so the shopper picks their app instead. Android shows its own list of UPI apps for the plain link.
 */
export function upiAppLinks(link: string): { app: string; href: string }[] {
  const q = link.slice(link.indexOf('?') + 1);
  return [
    { app: 'Google Pay', href: `gpay://upi/pay?${q}` },
    { app: 'PhonePe', href: `phonepe://pay?${q}` },
    { app: 'Paytm', href: `paytmmp://pay?${q}` },
  ];
}

/** iPhone or iPad (iPadOS reports itself as a Mac with touch). */
export function isAppleMobile(ua = typeof navigator === 'undefined' ? '' : navigator.userAgent, touch = typeof navigator === 'undefined' ? 0 : navigator.maxTouchPoints) {
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touch > 1);
}

/** Random, unguessable reference for the order link (the order number alone never opens an order). */
export function newToken() {
  const b = new Uint8Array(24);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}
