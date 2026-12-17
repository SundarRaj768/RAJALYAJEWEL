/**
 * Phase 4.7d: returns. Off by default with no assumed period, only within the owner's window after delivery,
 * staff decide, stock comes back on receipt, and refunds are recorded by the owner only for paid orders.
 */
import { execFileSync } from 'node:child_process';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FIXTURE } from '../../src/domain/checkout.cases';

const DB = 'aurum_returns_test';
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
const info = (token: string) => as(null, async (db) => (await db.query(`select public.return_info($1) as i`, [token])).rows[0].i);
const ask = (token: string, items: unknown, reason = 'damaged', details = '') =>
  as(null, (db) => db.query(`select public.request_return($1, $2, $3, $4)`, [token, JSON.stringify(items), reason, details]));
const call = (who: string, sql: string, params: unknown[]) => as(who, (db) => db.query(sql, params));
const onHand = async () => (await admin.query(`select on_hand from public.inventory where product_id = $1`, [productId])).rows[0].on_hand as number;

async function deliveredOrder(daysAgo = 1, qty = 2) {
  const r = await as(null, async (db) => (await db.query(`select public.place_order($1, $2, $3, $4, $5, 'cod') as r`, [
    JSON.stringify([{ product_id: productId, quantity: qty }]), JSON.stringify({ full_name: 'Asha K', email: `r${++n}@example.com`, phone: '9876543210' }),
    JSON.stringify({ full_name: 'Asha K', phone: '9876543210', line1: '12 Temple Street', city: 'Madurai', state: 'Tamil Nadu', pincode: '625001' }),
    PRICE * qty + 15000, `ret-${++n}-${Date.now()}`,
  ])).rows[0].r);
  expect(r.ok).toBe(true);
  const id = (await admin.query(`update public.orders set status = 'delivered' where order_number = $1 returning id`, [r.order_number])).rows[0].id;
  await admin.query(`insert into public.shipments (order_id, courier_name, delivered_at) values ($1, 'Test Courier', now() - make_interval(days => $2))`, [id, daysAgo]);
  return { ...r, id };
}

beforeAll(async () => {
  execFileSync('scripts/db-reset.sh', [DB], { env: { ...process.env, PGHOST: conn.host, PGPORT: String(conn.port) }, stdio: 'pipe' });
  admin = new pg.Client(conn);
  await admin.connect();
  const cat = (await admin.query(`select id from public.product_categories where is_active and deleted_at is null order by display_order limit 1`)).rows[0].id;
  const f = FIXTURE.necklace;
  productId = (await admin.query(`insert into public.products (sku, slug, name, category_id, price_minor, tax_rate_bp, status) values ($1, 'ret-necklace', $2, $3, $4, $5, 'draft') returning id`,
    [f.sku, f.name, cat, f.effective_price_minor, f.tax_rate_bp])).rows[0].id;
  await admin.query(`insert into public.product_images (product_id, url, kind) values ($1, 'images/products/test.webp', 'main')`, [productId]);
  await admin.query(`update public.products set status = 'active' where id = $1`, [productId]);
  await admin.query(`update public.inventory set on_hand = 100 where product_id = $1`, [productId]);
  await admin.query(`update public.checkout_settings set cod_enabled = true, checkout_enabled = true, shipping_fee_minor = 15000 where id = 1`);
  for (const who of ['owner', 'stock', 'viewer']) users[who] = (await admin.query(`insert into auth.users (email) values ($1) returning id`, [`${who}@test.local`])).rows[0].id;
  await admin.query(`insert into public.user_roles (user_id, role) values ($1, 'owner'), ($2, 'inventory_manager'), ($3, 'viewer')`, [users.owner, users.stock, users.viewer]);
}, 90_000);
afterAll(async () => { await admin?.end(); });

describe('returns', () => {
  it('are off with no period until the owner sets one, and need a period to switch on', async () => {
    const o = await deliveredOrder();
    expect((await info(o.token)).availability).toBe('off');
    expect(await err(ask(o.token, []))).toBe('22023');
    expect(await err(call('owner', `update public.return_settings set returns_enabled = true`, []))).toBe('23514'); // no period
    expect(await err(call('stock', `update public.return_settings set returns_enabled = true, window_days = 7`, []))).toBe('ok'); // RLS: nothing changes
    expect((await admin.query(`select returns_enabled from public.return_settings`)).rows[0].returns_enabled).toBe(false);
    await call('owner', `update public.return_settings set returns_enabled = true, window_days = 7, policy_text = 'Unworn pieces with tags.'`, []);
    expect(await info(o.token)).toMatchObject({ availability: 'available', window_days: 7, policy_text: 'Unworn pieces with tags.' });
  });

  it('only within the window after delivery, only items from the order, one request per order', async () => {
    const late = await deliveredOrder(8);
    expect((await info(late.token)).availability).toBe('window_closed');
    const o = await deliveredOrder(2);
    const i = await info(o.token);
    const item = i.items[0];
    expect(await err(ask(o.token, [{ item_id: item.id, quantity: 3 }]))).toBe('22023'); // more than bought
    expect(await err(ask(o.token, [{ item_id: '00000000-0000-4000-8000-000000000000', quantity: 1 }]))).toBe('22023');
    expect(await err(ask(o.token, [{ item_id: item.id, quantity: 1 }], 'other'))).toBe('22023'); // needs details
    expect(await err(ask(o.token, [{ item_id: item.id, quantity: 1 }], 'damaged', 'Clasp <b>broken</b>'))).toBe('22023');
    expect(await err(ask(o.token, [{ item_id: item.id, quantity: 1 }], 'damaged', 'Clasp broken on arrival'))).toBe('ok');
    expect(await err(ask(o.token, [{ item_id: item.id, quantity: 1 }]))).toBe('22023'); // already requested
    expect((await info(o.token)).request).toMatchObject({ status: 'requested', reason: 'damaged' });
    expect(await info('f'.repeat(48))).toBeNull();
  });

  it('staff decide, stock comes back on receipt, refunds need payment, the owner and a reference', async () => {
    const id = (await admin.query(`select r.id from public.return_requests r join public.orders o on o.id = r.order_id where r.status = 'requested'`)).rows[0].id;
    expect(await err(call('viewer', `select public.decide_return($1, true)`, [id]))).toBe('42501');
    expect(await err(call('stock', `select public.receive_return($1)`, [id]))).toBe('22023'); // not approved yet
    expect(await err(call('stock', `select public.decide_return($1, true, 'Please send it back with the box')`, [id]))).toBe('ok');
    expect(await err(call('stock', `select public.decide_return($1, false, 'no')`, [id]))).toBe('22023'); // already decided
    const before = await onHand();
    await call('stock', `select public.receive_return($1)`, [id]);
    expect(await onHand()).toBe(before + 1);
    // COD never confirmed paid: nothing to refund
    expect(await err(call('owner', `select public.record_refund($1, 1000, 'UPI-123456', true)`, [id]))).toBe('22023');
    const oid = (await admin.query(`select order_id from public.return_requests where id = $1`, [id])).rows[0].order_id;
    await admin.query(`update public.orders set payment_status = 'paid', paid_at = now() where id = $1`, [oid]);
    expect(await err(call('stock', `select public.record_refund($1, 1000, 'UPI-123456', true)`, [id]))).toBe('42501');
    expect(await err(call('owner', `select public.record_refund($1, 1000, 'UPI-123456', false)`, [id]))).toBe('22023');
    expect(await err(call('owner', `select public.record_refund($1, 1000, '', true)`, [id]))).toBe('22023');
    expect(await err(call('owner', `select public.record_refund($1, $2, 'UPI-123456', true)`, [id, PRICE + 1]))).toBe('22023'); // more than paid for 1 piece
    expect(await err(call('owner', `select public.record_refund($1, $2, 'UPI-123456', true)`, [id, PRICE]))).toBe('ok');
    const o = (await admin.query(`select payment_status from public.orders where id = $1`, [oid])).rows[0];
    expect(o.payment_status).toBe('paid'); // one of two pieces came back: not fully refunded
    const list = await as('viewer', async (db) => (await db.query(`select public.admin_returns('refunded') as l`)).rows[0].l);
    expect(list[0]).toMatchObject({ refund_minor: PRICE, refund_reference: 'UPI-123456' });
  });

  it('a declined return needs a reason the customer can read; staff tables stay private', async () => {
    const o = await deliveredOrder(1, 1);
    const item = (await info(o.token)).items[0];
    await ask(o.token, [{ item_id: item.id, quantity: 1 }], 'changed_mind');
    const id = (await admin.query(`select id from public.return_requests where order_id = $1`, [o.id])).rows[0].id;
    expect(await err(call('owner', `select public.decide_return($1, false, '')`, [id]))).toBe('22023');
    await call('owner', `select public.decide_return($1, false, 'Worn pieces cannot be returned')`, [id]);
    expect((await info(o.token)).request).toMatchObject({ status: 'rejected', staff_note: 'Worn pieces cannot be returned' });
    expect(await err(as(null, (db) => db.query(`select * from public.return_requests`)))).toBe('42501');
    expect(await err(as(null, (db) => db.query(`select * from public.return_settings`)))).toBe('42501');
    expect(await err(as(null, (db) => db.query(`select public.admin_returns('all')`)))).toBe('42501');
  });
});
