/**
 * Phase 4.7b: invoices. The same rules run in the database (issue_invoice) and in the demo backend.
 * Nothing here invents tax details: rates come from each product as the owner set them, and a
 * "Tax invoice" is only produced when the owner says the business is GST-registered and gives a GSTIN.
 */

export interface InvoiceSettings {
  legal_name: string;
  address: string;
  seller_state: string;
  gstin: string | null;
  prefix: string;
  default_hsn: string | null;
  note: string;
}

export const DEFAULT_INVOICE_SETTINGS: InvoiceSettings = { legal_name: '', address: '', seller_state: '', gstin: null, prefix: 'INV', default_hsn: null, note: '' };

export const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export const HSN_RE = /^[0-9]{4,8}$/;
export const INVOICE_PREFIX_RE = /^[A-Z]{1,6}$/;

export function validateInvoiceSettings(s: InvoiceSettings): Record<string, string> {
  const e: Record<string, string> = {};
  if (s.legal_name.trim().length < 2 || s.legal_name.length > 120 || /[<>]/.test(s.legal_name)) e.legal_name = 'Enter the business name as registered';
  if (s.address.trim().length < 10 || s.address.length > 400 || /[<>]/.test(s.address)) e.address = 'Enter the full business address';
  if (!s.seller_state) e.seller_state = 'Choose the state';
  if (s.gstin && !GSTIN_RE.test(s.gstin)) e.gstin = 'A GSTIN has 15 characters, like 33ABCDE1234F1Z5';
  if (!INVOICE_PREFIX_RE.test(s.prefix)) e.prefix = 'Use 1–6 capital letters';
  if (s.default_hsn && !HSN_RE.test(s.default_hsn)) e.default_hsn = 'HSN codes have 4 to 8 digits';
  if (s.note.length > 300 || /[<>]/.test(s.note)) e.note = 'Keep the note under 300 characters';
  return e;
}

/** Indian financial year (April–March) of a moment, in IST: "2026-27". */
export function financialYear(iso: string): string {
  const ist = new Date(new Date(iso).getTime() + 5.5 * 3600_000);
  const y = ist.getUTCFullYear();
  const start = ist.getUTCMonth() >= 3 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
}

export const invoiceNumber = (prefix: string, fy: string, n: number) => `${prefix}/${fy}/${String(n).padStart(4, '0')}`;

export interface InvoiceLine {
  name: string;
  sku: string;
  hsn: string | null;
  quantity: number;
  unit_price_minor: number;
  gross_minor: number;
  discount_minor: number;
  taxable_minor: number;
  rate_bp: number;
  cgst_minor: number;
  sgst_minor: number;
  igst_minor: number;
  total_minor: number;
}

export interface Invoice {
  number: string;
  kind: 'tax_invoice' | 'invoice';
  issued_at: string;
  order_number: string;
  placed_at: string;
  payment_method: string;
  seller: { legal_name: string; address: string; state: string; gstin: string | null };
  buyer: { name: string; phone: string; email: string; address: Record<string, string> };
  place_of_supply: string;
  intra_state: boolean;
  tax_included: boolean;
  lines: InvoiceLine[];
  subtotal_minor: number;
  discount_minor: number;
  coupon_code: string | null;
  shipping_minor: number;
  taxable_minor: number;
  cgst_minor: number;
  sgst_minor: number;
  igst_minor: number;
  tax_minor: number;
  total_minor: number;
  note: string;
}

export interface InvoiceItemIn { name: string; sku: string; hsn: string | null; quantity: number; unit_price_minor: number; line_total_minor: number; discount_minor: number; tax_rate_bp: number }

/**
 * Tax per line on the discounted amount, the same formula as checkout. The order's stored tax is what the
 * customer paid, so any rounding difference (at most a paisa or two) is put on the line with the most tax.
 */
export function buildInvoiceLines(items: InvoiceItemIn[], gst: boolean, taxIncluded: boolean, intra: boolean, orderTax: number | null, defaultHsn: string | null): InvoiceLine[] {
  const lines = items.map((i) => {
    const net = i.line_total_minor - i.discount_minor;
    const tax = !gst ? 0 : taxIncluded ? Math.round((net * i.tax_rate_bp) / (10000 + i.tax_rate_bp)) : Math.round((net * i.tax_rate_bp) / 10000);
    return { i, net, tax };
  });
  if (gst && orderTax != null && lines.length) {
    const diff = orderTax - lines.reduce((s, l) => s + l.tax, 0);
    if (diff !== 0) lines.reduce((a, b) => (b.tax > a.tax ? b : a)).tax += diff;
  }
  return lines.map(({ i, net, tax }) => {
    const taxable = gst && taxIncluded ? net - tax : net;
    const cgst = gst && intra ? Math.floor(tax / 2) : 0;
    return {
      name: i.name, sku: i.sku, hsn: i.hsn ?? defaultHsn, quantity: i.quantity, unit_price_minor: i.unit_price_minor,
      gross_minor: i.line_total_minor, discount_minor: i.discount_minor, taxable_minor: taxable, rate_bp: gst ? i.tax_rate_bp : 0,
      cgst_minor: cgst, sgst_minor: gst && intra ? tax - cgst : 0, igst_minor: gst && !intra ? tax : 0, total_minor: taxable + tax,
    };
  });
}

/** Splits a coupon discount over the lines it applies to, as checkout does (the remainder goes on the last one). */
export function splitDiscount(totals: number[], eligible: boolean[], discount: number): number[] {
  const sum = totals.reduce((s, t, k) => s + (eligible[k] ? t : 0), 0);
  const out = totals.map(() => 0);
  if (!discount || !sum) return out;
  let last = -1;
  eligible.forEach((e, k) => { if (e && totals[k] > 0) last = k; });
  let left = discount;
  totals.forEach((t, k) => {
    if (!eligible[k] || t <= 0) return;
    const share = k === last ? left : Math.floor((discount * t) / sum);
    out[k] = share;
    left -= share;
  });
  return out;
}
