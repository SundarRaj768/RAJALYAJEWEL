/**
 * Phase 4.8: sales report. Days are IST. Money that has come in (by the day it was confirmed paid) is kept
 * apart from money still waiting (unpaid, being checked, or cash on delivery not yet collected). No costs.
 */
export interface SalesReport {
  from: string;
  to: string;
  summary: {
    orders_placed: number; placed_minor: number; cancelled: number;
    collected_minor: number; collected_orders: number; refunded_minor: number;
    waiting_minor: number; waiting_orders: number; discount_minor: number; returns_requested: number;
  };
  daily: { date: string; orders: number; placed_minor: number; collected_minor: number; refunded_minor: number }[];
  top_products: { name: string; sku: string; quantity: number; value_minor: number }[];
  payment_methods: { method: string; orders: number; placed_minor: number; paid_minor: number }[];
  coupons: { code: string; uses: number; discount_minor: number }[];
}

export interface ReportOrder {
  id: string; status: string; payment_status: string; payment_method: string | null; placed_at: string; paid_at: string | null;
  total_minor: number; discount_minor: number; coupon_code: string | null;
  items: { name: string; sku: string; quantity: number; line_total_minor: number; discount_minor: number }[];
}
export interface ReportRefund { refund_minor: number; refunded_at: string }

/** Calendar date in India for a moment: "2026-12-17". */
export const istDate = (iso: string) => new Date(new Date(iso).getTime() + 5.5 * 3600_000).toISOString().slice(0, 10);
/** Today in India. */
export const istToday = (now = new Date()) => istDate(now.toISOString());
export const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

export function computeReport(orders: ReportOrder[], refunds: ReportRefund[], returnsRequestedAt: string[], from: string, to: string): SalesReport {
  const inRange = (d: string) => d >= from && d <= to;
  const placed = orders.filter((o) => inRange(istDate(o.placed_at)));
  const live = placed.filter((o) => o.status !== 'cancelled');
  const paid = orders.filter((o) => o.paid_at && ['paid', 'refunded'].includes(o.payment_status) && inRange(istDate(o.paid_at)));
  const refs = refunds.filter((r) => inRange(istDate(r.refunded_at)));
  const sum = <T,>(xs: T[], f: (x: T) => number) => xs.reduce((s, x) => s + f(x), 0);
  const waiting = live.filter((o) => ['unpaid', 'pending_verification'].includes(o.payment_status));
  const daily: SalesReport['daily'] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const l = live.filter((o) => istDate(o.placed_at) === d);
    daily.push({ date: d, orders: l.length, placed_minor: sum(l, (o) => o.total_minor),
      collected_minor: sum(paid.filter((o) => istDate(o.paid_at!) === d), (o) => o.total_minor), refunded_minor: sum(refs.filter((r) => istDate(r.refunded_at) === d), (r) => r.refund_minor) });
  }
  const prod = new Map<string, { name: string; sku: string; quantity: number; value_minor: number }>();
  for (const o of live) for (const i of o.items) {
    const k = `${i.name}|${i.sku}`;
    const p = prod.get(k) ?? { name: i.name, sku: i.sku, quantity: 0, value_minor: 0 };
    p.quantity += i.quantity;
    p.value_minor += i.line_total_minor - i.discount_minor;
    prod.set(k, p);
  }
  const methods = new Map<string, SalesReport['payment_methods'][number]>();
  for (const o of live) {
    const k = o.payment_method ?? 'unknown';
    const m = methods.get(k) ?? { method: k, orders: 0, placed_minor: 0, paid_minor: 0 };
    m.orders++;
    m.placed_minor += o.total_minor;
    if (['paid', 'refunded'].includes(o.payment_status)) m.paid_minor += o.total_minor;
    methods.set(k, m);
  }
  const coupons = new Map<string, SalesReport['coupons'][number]>();
  for (const o of live) if (o.coupon_code) {
    const c = coupons.get(o.coupon_code) ?? { code: o.coupon_code, uses: 0, discount_minor: 0 };
    c.uses++;
    c.discount_minor += o.discount_minor;
    coupons.set(o.coupon_code, c);
  }
  return {
    from, to,
    summary: {
      orders_placed: live.length, placed_minor: sum(live, (o) => o.total_minor), cancelled: placed.length - live.length,
      collected_minor: sum(paid, (o) => o.total_minor), collected_orders: paid.length, refunded_minor: sum(refs, (r) => r.refund_minor),
      waiting_minor: sum(waiting, (o) => o.total_minor), waiting_orders: waiting.length, discount_minor: sum(live, (o) => o.discount_minor),
      returns_requested: returnsRequestedAt.filter((t) => inRange(istDate(t))).length,
    },
    daily,
    top_products: [...prod.values()].sort((a, b) => b.value_minor - a.value_minor || a.name.localeCompare(b.name)).slice(0, 10),
    payment_methods: [...methods.values()].sort((a, b) => a.method.localeCompare(b.method)),
    coupons: [...coupons.values()].sort((a, b) => b.uses - a.uses || a.code.localeCompare(b.code)),
  };
}

const csvCell = (v: string | number) => {
  const s = String(v);
  // keep spreadsheet formulas out of exported text
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
const rs = (minor: number) => (minor / 100).toFixed(2);

/** Day-by-day CSV for an accountant; amounts in rupees. */
export function reportCsv(r: SalesReport): string {
  const rows: (string | number)[][] = [
    ['Date (IST)', 'Orders placed', 'Value of orders placed (₹)', 'Money collected (₹)', 'Refunds sent (₹)'],
    ...r.daily.map((d) => [d.date, d.orders, rs(d.placed_minor), rs(d.collected_minor), rs(d.refunded_minor)]),
    [],
    ['Total', r.summary.orders_placed, rs(r.summary.placed_minor), rs(r.summary.collected_minor), rs(r.summary.refunded_minor)],
    ['Still waiting for payment (₹)', '', rs(r.summary.waiting_minor), '', ''],
  ];
  return rows.map((row) => row.map(csvCell).join(',')).join('\n');
}
