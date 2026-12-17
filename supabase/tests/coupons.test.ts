/**
 * Phase 4.7a: coupons on orders: checked again when the order is placed, usage limits under load,
 * per-customer limits, and cancelled orders giving their use back.
 */
import { execFileSync } from 'node:child_process';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FIXTURE } from '../../src/domain/checkout.cases';

const DB = 'aurum_coupons_test';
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
async function code(c: pg.Client, sql: string, params: unknown[] = []) {
  try {
    await c.query(sql, params);
    return 'ok';
  } catch (e) {
    return (e as { code?: string }).code ?? 'error';
  }
}
async function place(coupon: string | null, expected: number, email = `c${++n}@example.com`) {
  return as(null, async (db) => (await db.query(`select public.place_order($1, $2, $3, $4, $5, 'cod', $6) as r`, [
    JSON.stringify([{ product_id: productId, quantity: 1 }]), JSON.stringify({ full_name: 'Asha K', email, phone: '9876543210' }),
    JSON.stringify({ full_name: 'Asha K', phone: '9876543210', line1: '12 Temple Street', city: 'Madurai', state: 'Tamil Nadu', pincode: '625001' }),
    expected, `cp-key-${++n}-${Date.now()}`, coupon,
  ])).rows[0].r);
}
const tenOff = PRICE - Math.floor(PRICE / 10) + 15000;

beforeAll(async () => {
  execFileSync('scripts/db-reset.sh', [DB], { env: { ...process.env, PGHOST: conn.host, PGPORT: String(conn.port) }, stdio: 'pipe' });
  admin = new pg.Client(conn);
  await admin.connect();
  const cat = (await admin.query(`select id from public.product_categories where is_active and deleted_at is null order by display_order limit 1`)).rows[0].id;
  const f = FIXTURE.necklace;
  productId = (await admin.query(`insert into public.products (sku, slug, name, category_id, price_minor, tax_rate_bp, status) values ($1, 'test-necklace', $2, $3, $4, $5, 'draft') returning id`,
    [f.sku, f.name, cat, f.effective_price_minor, f.tax_rate_bp])).rows[0].id;
  await admin.query(`insert into public.product_images (product_id, url, kind) values ($1, 'images/products/test.webp', 'main')`, [productId]);
  await admin.query(`update public.products set status = 'active' where id = $1`, [productId]);
  await admin.query(`update public.inventory set on_hand = 100 where product_id = $1`, [productId]);
  await admin.query(`update public.checkout_settings set cod_enabled = true, checkout_enabled = true, shipping_fee_minor = 15000 where id = 1`);
  await admin.query(`insert into public.coupons (code, kind, value) values ('TEN', 'percent', 10)`);
  await admin.query(`insert into public.coupons (code, kind, value, usage_limit) values ('ONCE', 'percent', 10, 1)`);
  await admin.query(`insert into public.coupons (code, kind, value, per_customer_limit) values ('MINE', 'percent', 10, 1)`);
  await admin.query(`insert into public.coupons (code, kind, value, usage_limit) values ('RACE', 'percent', 10, 1)`);
  for (const who of ['owner', 'pm']) {
    const { rows } = await admin.query(`insert into auth.users (email) values ($1) returning id`, [`${who}@test.local`]);
    users[who] = rows[0].id;
  }
  await admin.query(`insert into public.user_roles (user_id, role) values ($1, 'owner'), ($2, 'product_manager')`, [users.owner, users.pm]);
}, 90_000);
afterAll(async () => {
  await admin?.end();
});

describe('coupons on orders', () => {
  it('the order keeps the discount the database worked out, and records the use', async () => {
    const r = await place('ten', tenOff);
    expect(r.ok).toBe(true);
    const o = (await admin.query(`select coupon_code, discount_minor::int as d, total_minor::int as t, id from public.orders where order_number = $1`, [r.order_number])).rows[0];
    expect(o).toMatchObject({ coupon_code: 'TEN', d: Math.floor(PRICE / 10), t: tenOff });
    expect((await admin.query(`select count(*)::int as n from public.coupon_redemptions where order_id = $1`, [o.id])).rows[0].n).toBe(1);
    const view = await as(null, async (db) => (await db.query(`select public.get_order($1) as o`, [r.token])).rows[0].o);
    expect(view).toMatchObject({ coupon_code: 'TEN', discount_minor: Math.floor(PRICE / 10) });
  });
  it('a code that does not apply stops the order instead of silently charging more', async () => {
    expect(await place('NOSUCH', PRICE + 15000)).toMatchObject({ ok: false, reason: 'coupon' });
  });
  it('a total from the browser that ignores the discount is refused', async () => {
    expect(await place('TEN', PRICE + 15000)).toMatchObject({ ok: false, reason: 'total_changed' });
  });
  it('usage limits hold, and a cancelled order gives its use back', async () => {
    const first = await place('ONCE', tenOff);
    expect(first.ok).toBe(true);
    const second = await place('ONCE', tenOff);
    expect(second).toMatchObject({ ok: false, reason: 'coupon' });
    expect(second.quote.coupon.problem).toBe('used_up');
    const id = (await admin.query(`select id from public.orders where order_number = $1`, [first.order_number])).rows[0].id;
    await as('owner', async (db) => db.query(`select public.set_order_status($1, 'cancelled', 'Customer changed their mind')`, [id]));
    expect((await place('ONCE', tenOff)).ok).toBe(true);
  });
  it('per-customer limits use the shopper’s email', async () => {
    expect((await place('MINE', tenOff, 'same@example.com')).ok).toBe(true);
    expect(await place('MINE', tenOff, 'Same@Example.com')).toMatchObject({ ok: false, reason: 'coupon' });
    expect((await place('MINE', tenOff, 'other@example.com')).ok).toBe(true);
  });
  it('two shoppers, one last use: only one gets the discount', async () => {
    const [a, b] = await Promise.all([place('RACE', tenOff), place('RACE', tenOff)]);
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
  });
  it('only the owner manages coupons', async () => {
    await as('pm', async (db) => {
      expect((await db.query(`select count(*)::int as n from public.coupons`)).rows[0].n).toBeGreaterThan(0);
      expect(await code(db, `insert into public.coupons (code, kind, value) values ('PMCODE', 'percent', 50)`)).toBe('42501');
    });
    await as('owner', async (db) => {
      expect(await code(db, `insert into public.coupons (code, kind, value) values ('HALF', 'percent', 95)`)).toBe('23514');
      expect(await code(db, `insert into public.coupons (code, kind, value) values ('lower', 'percent', 5)`)).toBe('23514');
      expect(await code(db, `insert into public.coupons (code, kind, value) values ('FIVE', 'percent', 5)`)).toBe('ok');
    });
  });
});
