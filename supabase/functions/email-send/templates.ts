// Order emails: plain, branded and honest. Everything shown comes from the order itself; nothing is invented
// (no delivery promises, no policies). Every value is escaped. Pure functions: tested in Node, run in Deno.

export interface EmailItem { name: string; quantity: number; line_total_minor: number }
export interface EmailEvent { at: string; kind: string; to_status: string | null; note: string }
export interface EmailShipment { courier_name: string; tracking_number: string; tracking_url: string | null }
export interface EmailOrder {
  order_number: string;
  public_token: string;
  contact_name: string;
  status: string;
  payment_status: string;
  payment_method: string | null;
  subtotal_minor: number;
  shipping_minor: number;
  discount_minor: number;
  total_minor: number;
  placed_at: string;
  items: EmailItem[];
}
export interface Store { name: string; site: string }
export interface Mail { subject: string; html: string; text: string }

export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export const rupees = (minor: number) =>
  '₹' + (minor / 100).toLocaleString('en-IN', { minimumFractionDigits: minor % 100 ? 2 : 0, maximumFractionDigits: 2 });

const STATUS: Record<string, string> = {
  pending_payment: 'Awaiting payment', confirmed: 'Confirmed', packed: 'Packed', shipped: 'Shipped', delivered: 'Delivered', cancelled: 'Cancelled',
};
const METHOD: Record<string, string> = { cod: 'Cash on delivery', upi_manual: 'UPI', razorpay: 'Online payment' };
export const statusLabel = (s: string | null) => (s ? STATUS[s] ?? s.replace(/_/g, ' ') : '');

export const istTime = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' IST';

const orderLink = (store: Store, o: EmailOrder) => `${store.site}/#/order/${o.public_token}`;

/** One readable line for an order event, as the order page shows it. */
export function eventLine(e: EmailEvent): string {
  const note = e.note.trim();
  if (e.to_status && note) return `${statusLabel(e.to_status)}: ${note}`;
  if (e.to_status) return statusLabel(e.to_status);
  return note;
}

// ---------------------------------------------------------------- layout
function layout(store: Store, preheader: string, body: string, footer = 'This is a message about your order.'): string {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(store.name)}</title></head>
<body style="margin:0;background:#f6efe9;font-family:Georgia,'Times New Roman',serif;color:#2a1d17">
<span style="display:none!important;opacity:0;max-height:0;overflow:hidden">${esc(preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6efe9;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fffaf6;border:1px solid #ead7cc;border-radius:14px">
<tr><td style="padding:22px 28px 8px;text-align:center;border-bottom:1px solid #f0e2d9">
<div style="font-size:22px;letter-spacing:0.04em;color:#8f3a5a">${esc(store.name)}</div></td></tr>
<tr><td style="padding:22px 28px 26px;font-family:Helvetica,Arial,sans-serif;font-size:15px;line-height:1.55">${body}</td></tr>
<tr><td style="padding:14px 28px 20px;border-top:1px solid #f0e2d9;font-family:Helvetica,Arial,sans-serif;font-size:12px;color:#7a6a62;text-align:center">
${esc(footer)} ${esc(store.name)} · <a href="${esc(store.site)}" style="color:#8f3a5a">${esc(store.site.replace(/^https?:\/\//, ''))}</a></td></tr>
</table></td></tr></table></body></html>`;
}
const button = (href: string, label: string) =>
  `<p style="margin:22px 0 6px;text-align:center"><a href="${esc(href)}" style="display:inline-block;background:#8f3a5a;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:999px;font-weight:600">${esc(label)}</a></p>`;

function itemsTable(o: EmailOrder): string {
  const rows = o.items.map((i) => `<tr><td style="padding:6px 0">${esc(i.name)} <span style="color:#7a6a62">× ${i.quantity}</span></td><td style="padding:6px 0;text-align:right;white-space:nowrap">${rupees(i.line_total_minor)}</td></tr>`).join('');
  const line = (label: string, v: string, strong = false) =>
    `<tr><td style="padding:4px 0;${strong ? 'font-weight:700' : 'color:#5d4c44'}">${label}</td><td style="padding:4px 0;text-align:right;${strong ? 'font-weight:700' : ''}">${v}</td></tr>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #f0e2d9;border-bottom:1px solid #f0e2d9;margin:14px 0">${rows}</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
${line('Subtotal', rupees(o.subtotal_minor))}
${o.discount_minor > 0 ? line('Discount', '−' + rupees(o.discount_minor)) : ''}
${line('Delivery', o.shipping_minor > 0 ? rupees(o.shipping_minor) : 'Free')}
${line('Total', rupees(o.total_minor), true)}
</table>`;
}
const itemsText = (o: EmailOrder) =>
  o.items.map((i) => `- ${i.name} x ${i.quantity}: ${rupees(i.line_total_minor)}`).join('\n')
  + `\nSubtotal: ${rupees(o.subtotal_minor)}${o.discount_minor > 0 ? `\nDiscount: -${rupees(o.discount_minor)}` : ''}\nDelivery: ${o.shipping_minor > 0 ? rupees(o.shipping_minor) : 'Free'}\nTotal: ${rupees(o.total_minor)}`;

// ---------------------------------------------------------------- emails
export function orderPlaced(store: Store, o: EmailOrder): Mail {
  const method = o.payment_method ? METHOD[o.payment_method] ?? o.payment_method : '';
  const next = o.payment_method === 'upi_manual' && o.status === 'pending_payment'
    ? 'Please complete the UPI payment from your order page. The shop confirms the order once the payment is checked.'
    : o.payment_method === 'cod'
      ? 'You pay when the order is delivered. The shop will confirm your order shortly.'
      : 'The shop will confirm your order shortly.';
  const first = o.contact_name.split(/\s+/)[0] || 'there';
  const body = `<p style="margin:0 0 10px">Hello ${esc(first)},</p>
<p style="margin:0 0 6px">Thank you for your order <strong>${esc(o.order_number)}</strong>, placed ${esc(istTime(o.placed_at))}.</p>
${method ? `<p style="margin:0 0 6px;color:#5d4c44">Payment: ${esc(method)}</p>` : ''}
${itemsTable(o)}
<p style="margin:12px 0 0">${esc(next)}</p>
${button(orderLink(store, o), 'View your order')}
<p style="margin:10px 0 0;font-size:12.5px;color:#7a6a62;text-align:center">Keep this email: the button opens your order. Please do not share it.</p>`;
  return {
    subject: `Order ${o.order_number} received · ${store.name}`,
    html: layout(store, `Thank you for your order ${o.order_number}`, body),
    text: `Hello ${first},\n\nThank you for your order ${o.order_number}, placed ${istTime(o.placed_at)}.\n${method ? `Payment: ${method}\n` : ''}\n${itemsText(o)}\n\n${next}\n\nView your order: ${orderLink(store, o)}\n(Please do not share this link.)\n\n${store.name}`,
  };
}

export function orderUpdate(store: Store, o: EmailOrder, events: EmailEvent[], shipment: EmailShipment | null): Mail {
  const lines = events.map(eventLine).filter(Boolean);
  // the order's status now (read when the email is written), not just the last step listed
  const latest = o.status;
  const first = o.contact_name.split(/\s+/)[0] || 'there';
  const track = shipment && (shipment.tracking_number || shipment.tracking_url)
    ? `<p style="margin:12px 0 0;color:#5d4c44">${esc(shipment.courier_name)}${shipment.tracking_number ? ` · Tracking number <strong>${esc(shipment.tracking_number)}</strong>` : ''}${shipment.tracking_url ? ` · <a href="${esc(shipment.tracking_url)}" style="color:#8f3a5a">Track the parcel</a>` : ''}</p>`
    : '';
  const body = `<p style="margin:0 0 10px">Hello ${esc(first)},</p>
<p style="margin:0 0 10px">There is an update on your order <strong>${esc(o.order_number)}</strong>.</p>
<ul style="margin:0 0 6px;padding-left:20px">${lines.map((l) => `<li style="margin:4px 0">${esc(l)}</li>`).join('')}</ul>
<p style="margin:10px 0 0">Order status: <strong>${esc(statusLabel(latest))}</strong></p>
${track}
${button(orderLink(store, o), 'View your order')}`;
  const subjectBit = lines.length === 1 && lines[0].length <= 60 ? lines[0] : statusLabel(latest);
  return {
    subject: `Order ${o.order_number}: ${subjectBit} · ${store.name}`,
    html: layout(store, `Update on order ${o.order_number}`, body),
    text: `Hello ${first},\n\nThere is an update on your order ${o.order_number}:\n${lines.map((l) => `- ${l}`).join('\n')}\n\nOrder status: ${statusLabel(latest)}\n${shipment && (shipment.tracking_number || shipment.tracking_url) ? `${shipment.courier_name}${shipment.tracking_number ? ` · Tracking number ${shipment.tracking_number}` : ''}${shipment.tracking_url ? ` · ${shipment.tracking_url}` : ''}\n` : ''}\nView your order: ${orderLink(store, o)}\n\n${store.name}`,
  };
}

export function staffNewOrder(store: Store, o: EmailOrder): Mail {
  const method = o.payment_method ? METHOD[o.payment_method] ?? o.payment_method : '';
  const admin = `${store.site}/#/admin/orders`;
  const body = `<p style="margin:0 0 8px">New order <strong>${esc(o.order_number)}</strong> from ${esc(o.contact_name)}, ${esc(istTime(o.placed_at))}.</p>
<p style="margin:0;color:#5d4c44">${esc(method)} · ${esc(statusLabel(o.status))}</p>
${itemsTable(o)}
${button(admin, 'Open orders')}`;
  return {
    subject: `New order ${o.order_number} · ${rupees(o.total_minor)}`,
    html: layout(store, `New order ${o.order_number}`, body, 'Sent by your website to the store owner.'),
    text: `New order ${o.order_number} from ${o.contact_name}, ${istTime(o.placed_at)}.\n${method} · ${statusLabel(o.status)}\n\n${itemsText(o)}\n\nOpen orders: ${admin}`,
  };
}

export function testEmail(store: Store): Mail {
  const body = `<p style="margin:0 0 10px">This is a test email from your website.</p>
<p style="margin:0">If you can read this, order emails are working: shoppers get their order confirmation and updates, and you get new-order alerts.</p>
${button(`${store.site}/#/admin`, 'Open the admin')}`;
  return {
    subject: `Test email · ${store.name}`,
    html: layout(store, 'Order emails are working', body, 'Sent by your website to the store owner.'),
    text: `This is a test email from your website.\nIf you can read this, order emails are working.\n\n${store.site}/#/admin`,
  };
}
