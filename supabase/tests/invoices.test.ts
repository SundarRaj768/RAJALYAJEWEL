/**
 * Phase 4.7b: invoices. Owner only, after payment, numbered per financial year, tax only when GST-registered,
 * CGST+SGST within the state and IGST outside it, totals equal to what the customer paid, and private.
 */
import { execFileSync } from 'node:child_process';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FIXTURE } from '../../src/domain/checkout.cases';
import { financialYear } from '../../src/domain/invoice';

const DB = 'aurum_invoices_test';
const conn = { host: process.env.PGHOST ?? '/tmp/pg', port: Number(process.env.PGPORT ?? 54329), user: 'postgres', database: DB };
let admin: pg.Client;
const pid: string[] = [];
const users: Record<string, string> = {};
let n = 0;
const A = FIXTURE.necklace;
const B = FIXTURE.ring;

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
async function place(state: string, coupon: string | null = null) {
  const items = [{ product_id: pid[0], quantity: 1 }, { product_id: pid[1], quantity: 2 }];
  const q = await as(null, async (db) => (await db.query(`select public.quote_cart($1, $2, $3) as q`, [JSON.stringify(items), state, coupon])).rows[0].q);
  const r = await as(null, async (db) => (await db.query(`select public.place_order($1, $2, $3, $4, $5, 'cod', $6) as r`, [
    JSON.stringify(items), JSON.stringify({ full_name: 'Asha K', email: `i${++n}@example.com`, phone: '9876543210' }),
    JSON.stringify({ full_name: 'Asha K', phone: '9876543210', line1: '12 Temple Street', city: 'City', state, pincode: '625001' }),
    q.total_minor, `inv-key-${++n}-${Date.now()}`, coupon,
  ])).rows[0].r);
  expect(r.ok).toBe(true);
  return { ...r, quote: q };
}
const markPaid = (num: string) => admin.query(`update public.orders set payment_status = 'paid', paid_at = now() where order_number = $1`, [num]);
const issue = (who: string, num: string) => as(who, async (db) => (await db.query(`select public.issue_invoice($1) as r`, [num])).rows[0].r);

beforeAll(async () => {
  execFileSync('scripts/db-reset.sh', [DB], { env: { ...process.env, PGHOST: conn.host, PGPORT: String(conn.port) }, stdio: 'pipe' });
  admin = new pg.Client(conn);
  await admin.connect();
  const cats = (await admin.query(`select id, slug from public.product_categories where is_active and deleted_at is null order by display_order limit 2`)).rows;
  for (const [k, f] of [A, B].entries()) {
    const id = (await admin.query(`insert into public.products (sku, slug, name, category_id, price_minor, tax_rate_bp, status) values ($1, $2, $3, $4, $5, $6, 'draft') returning id`,
      [f.sku, `inv-${k}`, f.name, cats[k].id, f.effective_price_minor, f.tax_rate_bp])).rows[0].id;
    await admin.query(`insert into public.product_images (product_id, url, kind) values ($1, 'images/products/test.webp', 'main')`, [id]);
    await admin.query(`update public.products set status = 'active' where id = $1`, [id]);
    await admin.query(`update public.inventory set on_hand = 100 where product_id = $1`, [id]);
    pid.push(id);
  }
  await admin.query(`update public.checkout_settings set cod_enabled = true, checkout_enabled = true, shipping_fee_minor = 15000 where id = 1`);
  await admin.query(`insert into public.coupons (code, kind, value, category_slugs) values ('RINGS5', 'percent', 5, $1)`, [[cats[1].slug]]);
  for (const who of ['owner', 'stock']) {
    users[who] = (await admin.query(`insert into auth.users (email) values ($1) returning id`, [`${who}@test.local`])).rows[0].id;
  }
  await admin.query(`insert into public.user_roles (user_id, role) values ($1, 'owner'), ($2, 'inventory_manager')`, [users.owner, users.stock]);
}, 90_000);
afterAll(async () => { await admin?.end(); });

describe('invoices', () => {
  it('needs payment, the business details, and the owner', async () => {
    const o = await place('Tamil Nadu');
    expect(await err(issue('owner', o.order_number))).toBe('22023'); // not paid
    await markPaid(o.order_number);
    expect(await err(issue('owner', o.order_number))).toBe('22023'); // no business details
    await admin.query(`update public.invoice_settings set legal_name = 'Rajalya Jewel', address = '1 Main Road, Madurai 625001', seller_state = 'Tamil Nadu'`);
    expect(await err(issue('stock', o.order_number))).toBe('42501');
    expect(await err(as(null, (db) => db.query(`select public.issue_invoice($1)`, [o.order_number])))).toBe('42501');
    const r = await issue('owner', o.order_number);
    expect(r.number).toBe(`INV/${financialYear(new Date().toISOString())}/0001`);
    expect((await issue('owner', o.order_number)).number).toBe(r.number); // issuing twice gives the same invoice
  });

  it('without GST registration it is a plain invoice with no tax, totals as paid', async () => {
    const o = await place('Kerala');
    await markPaid(o.order_number);
    const r = await issue('owner', o.order_number);
    expect(r.number.endsWith('/0002')).toBe(true);
    const inv = await as(null, async (db) => (await db.query(`select public.get_invoice($1) as i`, [o.token])).rows[0].i);
    expect(inv).toMatchObject({ kind: 'invoice', tax_minor: 0, total_minor: o.quote.total_minor, seller: { gstin: null } });
    expect(inv.lines.every((l: { rate_bp: number }) => l.rate_bp === 0)).toBe(true);
  });

  it('a GST-registered shop needs a GSTIN, then splits CGST/SGST in-state and IGST out of state', async () => {
    await admin.query(`update public.checkout_settings set gst_registered = true, prices_include_tax = true where id = 1`);
    const local = await place('Tamil Nadu', 'RINGS5');
    const away = await place('Karnataka');
    await markPaid(local.order_number);
    await markPaid(away.order_number);
    expect(await err(issue('owner', local.order_number))).toBe('22023'); // no GSTIN yet
    await admin.query(`update public.invoice_settings set gstin = '33ABCDE1234F1Z5', default_hsn = '7113'`);
    await issue('owner', local.order_number);
    await issue('owner', away.order_number);
    const get = (t: string) => as(null, async (db) => (await db.query(`select public.get_invoice($1) as i`, [t])).rows[0].i);
    const a = await get(local.token);
    expect(a).toMatchObject({ kind: 'tax_invoice', intra_state: true, igst_minor: 0, seller: { gstin: '33ABCDE1234F1Z5' }, total_minor: local.quote.total_minor });
    expect(a.tax_minor).toBe(local.quote.tax_minor);
    expect(a.cgst_minor + a.sgst_minor).toBe(local.quote.tax_minor);
    expect(Math.abs(a.cgst_minor - a.sgst_minor)).toBeLessThanOrEqual(a.lines.length);
    // the 5% coupon only touched the ring line
    const ring = a.lines.find((l: { sku: string }) => l.sku === B.sku);
    const neck = a.lines.find((l: { sku: string }) => l.sku === A.sku);
    expect(ring.discount_minor).toBe(Math.floor(B.effective_price_minor * 2 * 0.05));
    expect(neck.discount_minor).toBe(0);
    expect(ring.hsn).toBe('7113');
    expect(a.lines.reduce((s: number, l: { total_minor: number }) => s + l.total_minor, 0) + a.shipping_minor).toBe(a.total_minor);
    const b = await get(away.token);
    expect(b).toMatchObject({ intra_state: false, cgst_minor: 0, sgst_minor: 0, igst_minor: away.quote.tax_minor });
  });

  it('stays private: no listing, no guessing, frozen once issued', async () => {
    expect(await err(as(null, (db) => db.query(`select * from public.invoices`)))).toBe('42501');
    expect(await err(as(null, (db) => db.query(`select * from public.invoice_settings`)))).toBe('42501');
    expect(await as(null, async (db) => (await db.query(`select public.get_invoice($1) as i`, ['0'.repeat(48)])).rows[0].i)).toBeNull();
    expect(await as(null, async (db) => (await db.query(`select public.get_invoice($1) as i`, ["' or 1=1 --"])).rows[0].i)).toBeNull();
    expect(await err(as('owner', (db) => db.query(`update public.invoices set data = '{}'`)))).toBe('42501');
    expect(await err(as('owner', (db) => db.query(`delete from public.invoices`)))).toBe('42501');
    expect(await err(as('stock', (db) => db.query(`update public.invoice_settings set legal_name = 'X Y'`)))).toBe('ok'); // RLS: updates nothing
    expect((await admin.query(`select legal_name from public.invoice_settings`)).rows[0].legal_name).toBe('Rajalya Jewel');
    expect(await err(as('owner', (db) => db.query(`update public.invoice_settings set gstin = 'NOTAGSTIN'`)))).toBe('23514');
  });
});
