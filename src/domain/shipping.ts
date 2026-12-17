/**
 * Phase 4.6: couriers, tracking and customer messages.
 * Tracking shows only what the store enters. Messages are written here (one place for the wording)
 * and sent by staff from their own email or WhatsApp; nothing is sent automatically.
 */
import { rupeesText } from './money';
import type { OrderEvent, OrderView } from './orders';

export interface Courier {
  id: string;
  name: string;
  /** https://… with {awb} where the tracking number goes; null until the owner adds the courier's page */
  tracking_url_template: string | null;
  needs_tracking_number: boolean;
  is_active: boolean;
  display_order: number;
}
export interface Shipment {
  courier: string;
  tracking_number: string;
  tracking_url: string | null;
  expected_delivery: string | null;
  shipped_at: string;
  delivered_at: string | null;
  courier_id?: string | null;
}

export const TRACKING_RE = /^[A-Z0-9-]{4,40}$/;
export const TRACKING_TEMPLATE_RE = /^https:\/\/[^\s<>"]+$/;

export function validateCourier(c: Pick<Courier, 'name' | 'tracking_url_template'>): Record<string, string> {
  const e: Record<string, string> = {};
  if (c.name.trim().length < 2 || c.name.length > 60 || /[<>]/.test(c.name)) e.name = 'Enter the courier name';
  const t = c.tracking_url_template;
  if (t && (!TRACKING_TEMPLATE_RE.test(t) || !t.includes('{awb}'))) e.tracking_url_template = 'Use the courier’s https tracking address with {awb} where the tracking number goes';
  return e;
}

export function trackingUrl(template: string | null, awb: string): string | null {
  return template && awb ? template.replace('{awb}', encodeURIComponent(awb)) : null;
}

export type TrackingKind = 'in_transit' | 'out_for_delivery' | 'delivery_attempted' | 'note';
export const TRACKING_KIND_LABEL: Record<TrackingKind, string> = {
  in_transit: 'In transit',
  out_for_delivery: 'Out for delivery',
  delivery_attempted: 'Delivery attempted',
  note: 'Update from the store',
};
export const trackingNote = (kind: TrackingKind, note: string) => `${TRACKING_KIND_LABEL[kind]}${note.trim() ? `: ${note.trim()}` : ''}`;

// ---------------------------------------------------------------- customer messages
export type NotificationKind = 'order_placed' | 'payment_received' | 'payment_rejected' | 'order_shipped' | 'tracking_update' | 'order_delivered' | 'order_cancelled';
export type NotificationStatus = 'queued' | 'sent' | 'skipped';
export interface OrderNotification { id: string; kind: NotificationKind; status: NotificationStatus; sent_via: 'email' | 'whatsapp' | 'other' | null; sent_at: string | null; created_at: string }
export const NOTIFICATION_LABEL: Record<NotificationKind, string> = {
  order_placed: 'Order received',
  payment_received: 'Payment received',
  payment_rejected: 'Payment not found',
  order_shipped: 'Order shipped',
  tracking_update: 'Delivery update',
  order_delivered: 'Order delivered',
  order_cancelled: 'Order cancelled',
};

/** Same mapping as the database trigger queue_notification(). */
export function notificationFor(e: OrderEvent): NotificationKind | null {
  if (e.kind === 'placed') return 'order_placed';
  if (e.kind === 'expired') return 'order_cancelled';
  if (e.kind === 'status' && e.to_status === 'shipped') return 'order_shipped';
  if (e.kind === 'status' && e.to_status === 'delivered') return 'order_delivered';
  if (e.kind === 'status' && e.to_status === 'cancelled') return 'order_cancelled';
  if (e.kind === 'payment' && (e.note === 'Payment received' || e.note === 'Cash payment received')) return 'payment_received';
  if (e.kind === 'payment' && e.note.startsWith('Payment not found:')) return 'payment_rejected';
  if (e.kind === 'shipping' && !e.note.startsWith('Courier details updated:')) return 'tracking_update';
  return null;
}

/** Plain-text message for one step of an order. Contains the order link, never the address or payment details. */
export function composeMessage(kind: NotificationKind, o: OrderView, shop: string, siteUrl: string | null) {
  const link = siteUrl ? `${siteUrl.replace(/\/$/, '')}/#/order/${o.token}` : '';
  const hello = `Hello ${o.contact.full_name.split(' ')[0] || 'there'},`;
  const ship = o.shipment;
  const lastUpdate = [...o.events].reverse().find((e) => e.kind === 'shipping');
  const lines: Record<NotificationKind, string[]> = {
    order_placed: [
      `Thank you for your order ${o.order_number} (${rupeesText(o.total_minor)}).`,
      o.payment_method === 'cod' ? 'You pay in cash when it is delivered.'
        : o.payment_method === 'upi_manual' ? 'Please complete the UPI payment from your order page; your pieces are held for you meanwhile.' : '',
    ],
    payment_received: [`We have received your payment for order ${o.order_number}. Thank you!`],
    payment_rejected: [`We could not find your payment for order ${o.order_number}${o.payment_note ? `: ${o.payment_note}` : ''}.`, 'Please check and send the payment details again from your order page.'],
    order_shipped: [
      `Your order ${o.order_number} is on its way.`,
      ship ? `Courier: ${ship.courier}${ship.tracking_number ? `, tracking number ${ship.tracking_number}` : ''}.` : '',
      ship?.tracking_url ? `Track it here: ${ship.tracking_url}` : '',
      ship?.expected_delivery ? `Expected by ${new Date(`${ship.expected_delivery}T00:00:00+05:30`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' })}.` : '',
    ],
    tracking_update: [`Update on your order ${o.order_number}: ${lastUpdate?.note ?? 'there is a new delivery update'}.`],
    order_delivered: [`Your order ${o.order_number} has been delivered. We hope you love it!`],
    order_cancelled: [`Your order ${o.order_number} has been cancelled${o.events.at(-1)?.note ? `: ${o.events.at(-1)!.note}` : ''}.`],
  };
  const body = [hello, '', ...lines[kind].filter(Boolean), ...(link ? ['', `Your order: ${link}`] : []), '', shop].join('\n');
  return { subject: `${shop}: ${NOTIFICATION_LABEL[kind]} (${o.order_number})`, body };
}

export const mailtoLink = (to: string, m: { subject: string; body: string }) =>
  `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(m.subject)}&body=${encodeURIComponent(m.body)}`;

/** WhatsApp to the customer's own number, opened by staff (no automation). Indian 10-digit numbers get +91. */
export function whatsappLink(phone: string, m: { body: string }) {
  const digits = phone.replace(/\D/g, '');
  const intl = digits.length === 10 ? `91${digits}` : digits.replace(/^0+/, '');
  return `https://wa.me/${intl}?text=${encodeURIComponent(m.body)}`;
}
