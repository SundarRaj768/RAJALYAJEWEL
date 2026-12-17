/**
 * Phase 4.8: the database report matches the shared rules (src/domain/reports.ts) on the same orders,
 * keeps collected and waiting money apart, uses IST days, and is staff only.
 */
import { execFileSync } from 'node:child_process';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FIXTURE } from '../../src/domain/checkout.cases';
import { computeReport } from '../../src/domain/reports';
import type { ReportOrder } from '../../src/domain/reports';

const DB = 'aurum_reports_test';
const conn = { host: process.env.PGHOST ?? '/tmp/pg', port: Number(process.env.PGPORT ?? 54329), user: 'postgres', database: DB };
let admin: pg.Client;
let productId = '';
const users: Record<string, string> = {};
let n = 0;
const PRICE = FIXTURE.necklace.effective_price_minor;

async function as<T>(who: string | null, fn: (c: pg.Client) => Promise<T>): Promise<T> {
  const c = new pg.Client(conn);
  await c.connect();
  try {
    await c.query(`set role ${who ? 'authenticated' : 'anon'}`);
    await c.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify(who ? { sub: users[who], role: 'authenticated' } : { role: 'anon' })]);
    return await fn(c);
  } finally {
    await c.end();
  }
}
async function err(p: Promise<unknown>) {
  try { await p; return 'ok'; } catch (e) { return (e as { code?: string }).code ?? 'error'; }
}
async function place(method: 'cod' | 'upi_manual' = 'cod') {
  const r = await as(null, async (db) => (await db.query(`select public.place_order($1, $2, $3, $4, $5, $6) as r`, [
    JSON.stringify([{ product_id: productId, quantity: 1 }]), JSON.stringify({ full_name: 'Asha K', email: `p${++n}@example.com`, phone: '9876543210' }),
    JSON.stringify({ full_name: 'Asha K', phone: '9876543210', line1: '12 Temple Street', city: 'Madurai', state: 'Tamil Nadu', pincode: '625001' }),
    PRICE + 15000, `rep-${++n}-${Date.now()}`, method,
  ])).rows[0].r);
  expect(r.ok).toBe(true);
  return r.order_number as string;
}

beforeAll(async () => {
  execFileSync('scripts/db-reset.sh', [DB], { env: { ...process.env, PGHOST: conn.host, PGPORT: String(conn.port) }, stdio: 'pipe' });
  admin = new pg.Client(conn);
  await admin.connect();
  const cat = (await admin.query(`select id from public.product_categories where is_active and deleted_at is null order by display_order limit 1`)).rows[0].id;
  const f = FIXTURE.necklace;
  productId = (await admin.query(`insert into public.products (sku, slug, name, category_id, price_minor, tax_rate_bp, status) values ($1, 'rep-necklace', $2, $3, $4, $5, 'draft') returning id`,
    [f.sku, f.name, cat, f.effective_price_minor, f.tax_rate_bp])).rows[0].id;
  await admin.query(`insert into public.product_images (product_id, url, kind) values ($1, 'images/products/test.webp', 'main')`, [productId]);
  await admin.query(`update public.products set status = 'active' where id = $1`, [productId]);
  await admin.query(`update public.inventory set on_hand = 100 where product_id = $1`, [productId]);
  await admin.query(`update public.checkout_settings set cod_enabled = true, upi_enabled = true, upi_id = 'shop@upi', checkout_enabled = true, shipping_fee_minor = 15000 where id = 1`);
  for (const who of ['owner', 'viewer', 'pm', 'customer']) users[who] = (await admin.query(`insert into auth.users (email) values ($1) returning id`, [`${who}@test.local`])).rows[0].id;
  await admin.query(`insert into public.user_roles (user_id, role) values ($1, 'owner'), ($2, 'viewer'), ($3, 'product_manager')`, [users.owner, users.viewer, users.pm]);

  // a paid UPI order, an unpaid COD order, one being checked, one cancelled; times straddling IST midnight
  const a = await place('upi_manual');
  await admin.query(`update public.orders set placed_at = '2026-12-09T18:40:00Z', payment_status = 'paid', paid_at = '2026-12-10T05:00:00Z', status = 'confirmed' where order_number = $1`, [a]);
  const b = await place('cod');
  await admin.query(`update public.orders set placed_at = '2026-12-10T18:20:00Z' where order_number = $1`, [b]); // still 10 Dec in IST
  const c = await place('upi_manual');
  await admin.query(`update public.orders set placed_at = '2026-12-11T06:00:00Z', payment_status = 'pending_verification' where order_number = $1`, [c]);
  const d = await place('cod');
  await admin.query(`update public.orders set placed_at = '2026-12-11T07:00:00Z', status = 'cancelled' where order_number = $1`, [d]);
}, 90_000);
afterAll(async () => { await admin?.end(); });

describe('sales report', () => {
  it('is for staff who can see orders only', async () => {
    expect(await err(as(null, (db) => db.query(`select public.sales_report('2026-12-01', '2026-12-31')`)))).toBe('42501');
    expect(await err(as('customer', (db) => db.query(`select public.sales_report('2026-12-01', '2026-12-31')`)))).toBe('42501');
    expect(await err(as('pm', (db) => db.query(`select public.sales_report('2026-12-01', '2026-12-31')`)))).toBe('42501');
    expect(await err(as('viewer', (db) => db.query(`select public.sales_report('2026-12-01', '2026-12-31')`)))).toBe('ok');
    expect(await err(as('owner', (db) => db.query(`select public.sales_report('2026-12-31', '2026-12-01')`)))).toBe('22023');
  });

  it('keeps collected and waiting apart, by IST day, and matches the shared rules', async () => {
    const r = await as('owner', async (db) => (await db.query(`select public.sales_report('2026-12-01', '2026-12-15') as r`)).rows[0].r);
    const total = PRICE + 15000;
    expect(r.summary).toMatchObject({ orders_placed: 3, cancelled: 1, collected_minor: total, collected_orders: 1, waiting_minor: total * 2, waiting_orders: 2 });
    expect(r.daily.find((d: { date: string }) => d.date === '2026-12-10')).toMatchObject({ orders: 2, collected_minor: total });
    expect(JSON.stringify(r)).not.toMatch(/cost/i);

    const rows = (await admin.query(`select o.id, o.status::text, o.payment_status::text, o.payment_method::text, o.placed_at, o.paid_at, o.total_minor::int, o.discount_minor::int, o.coupon_code,
      (select json_agg(json_build_object('name', i.name, 'sku', i.sku, 'quantity', i.quantity, 'line_total_minor', i.line_total_minor::int, 'discount_minor', i.discount_minor::int)) from public.order_items i where i.order_id = o.id) as items
      from public.orders o`)).rows;
    const orders: ReportOrder[] = rows.map((x) => ({ ...x, placed_at: x.placed_at.toISOString(), paid_at: x.paid_at?.toISOString() ?? null }));
    const ts = computeReport(orders, [], [], '2026-12-01', '2026-12-15');
    expect(r.summary).toEqual(ts.summary);
    expect(r.daily).toEqual(ts.daily);
    expect(r.top_products).toEqual(ts.top_products);
    expect(r.payment_methods).toEqual(ts.payment_methods);
  });
});
