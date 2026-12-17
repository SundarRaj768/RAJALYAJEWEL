/**
 * Push notifications: opt-in per order (secret link) or per staff member; only order updates are queued;
 * nobody can read device tokens or the outbox from the website.
 */
import { execFileSync } from 'node:child_process';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FIXTURE } from '../../src/domain/checkout.cases';

const DB = 'aurum_push_test';
const conn = { host: process.env.PGHOST ?? '/tmp/pg', port: Number(process.env.PGPORT ?? 54329), user: 'postgres', database: DB };
let admin: pg.Client;
let productId = '';
const users: Record<string, string> = {};
const DEV = 'fcm-device-token-for-testing_123:abc';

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
async function order() {
  return as(null, async (db) => (await db.query(`select public.place_order($1, $2, $3, $4, $5, 'cod') as r`, [
    JSON.stringify([{ product_id: productId, quantity: 1 }]), JSON.stringify({ full_name: 'Asha K', email: `p${Date.now()}${Math.random()}@example.com`, phone: '9876543210' }),
    JSON.stringify({ full_name: 'Asha K', phone: '9876543210', line1: '12 Temple Street', city: 'Madurai', state: 'Tamil Nadu', pincode: '625001' }),
    FIXTURE.necklace.effective_price_minor + 15000, `push-${Date.now()}-${Math.random()}`,
  ])).rows[0].r);
}

beforeAll(async () => {
  execFileSync('scripts/db-reset.sh', [DB], { env: { ...process.env, PGHOST: conn.host, PGPORT: String(conn.port) }, stdio: 'pipe' });
  admin = new pg.Client(conn);
  await admin.connect();
  const cat = (await admin.query(`select id from public.product_categories where is_active and deleted_at is null order by display_order limit 1`)).rows[0].id;
  const f = FIXTURE.necklace;
  productId = (await admin.query(`insert into public.products (sku, slug, name, category_id, price_minor, tax_rate_bp, status) values ($1, 'push-necklace', $2, $3, $4, $5, 'draft') returning id`,
    [f.sku, f.name, cat, f.effective_price_minor, f.tax_rate_bp])).rows[0].id;
  await admin.query(`insert into public.product_images (product_id, url, kind) values ($1, 'images/products/test.webp', 'main')`, [productId]);
  await admin.query(`update public.products set status = 'active' where id = $1`, [productId]);
  await admin.query(`update public.inventory set on_hand = 100 where product_id = $1`, [productId]);
  await admin.query(`update public.checkout_settings set cod_enabled = true, checkout_enabled = true, shipping_fee_minor = 15000 where id = 1`);
  for (const who of ['owner', 'pm', 'customer']) users[who] = (await admin.query(`insert into auth.users (email) values ($1) returning id`, [`${who}@test.local`])).rows[0].id;
  await admin.query(`insert into public.user_roles (user_id, role) values ($1, 'owner'), ($2, 'product_manager')`, [users.owner, users.pm]);
}, 90_000);
afterAll(async () => { await admin?.end(); });

describe('push notifications', () => {
  it('a shopper opts in for one order with its link; staff opt in for new-order alerts', async () => {
    const o = await order();
    expect(await as(null, async (db) => (await db.query(`select public.push_subscribe_order($1, $2) as r`, [DEV, 'f'.repeat(48)])).rows[0].r)).toBe(false);
    expect(await as(null, async (db) => (await db.query(`select public.push_subscribe_order($1, $2) as r`, [DEV, o.token])).rows[0].r)).toBe(true);
    expect(await as(null, async (db) => (await db.query(`select public.push_state($1, $2) as r`, [DEV, o.token])).rows[0].r)).toBe(true);
    expect(await err(as(null, (db) => db.query(`select public.push_subscribe_order($1, $2)`, ['bad token <x>', o.token])))).toBe('23514');
    expect(await err(as('customer', (db) => db.query(`select public.push_subscribe_staff($1)`, [DEV])))).toBe('42501');
    expect(await err(as('pm', (db) => db.query(`select public.push_subscribe_staff($1)`, [DEV])))).toBe('42501');
    expect(await err(as('owner', (db) => db.query(`select public.push_subscribe_staff($1)`, ['staff-device-token-0123456789'])))).toBe('ok');
  });
  it('queues order updates for the order’s devices and new-order alerts for staff, nothing else', async () => {
    await admin.query(`delete from public.push_outbox`);
    const o = await order();
    let box = (await admin.query(`select token, title, link from public.push_outbox`)).rows;
    expect(box).toEqual([{ token: 'staff-device-token-0123456789', title: `New order ${o.order_number}`, link: '/#/admin/orders' }]);
    await as(null, (db) => db.query(`select public.push_subscribe_order($1, $2)`, [DEV, o.token]));
    await admin.query(`delete from public.push_outbox`);
    const id = (await admin.query(`select id from public.orders where order_number = $1`, [o.order_number])).rows[0].id;
    await admin.query(`insert into public.order_events (order_id, kind, note, visible_to_customer) values ($1, 'note', 'Internal only', false), ($1, 'note', 'Shipped with Test Courier', true)`, [id]);
    box = (await admin.query(`select token, title, body, link from public.push_outbox`)).rows;
    expect(box).toEqual([{ token: DEV, title: `Order ${o.order_number}`, body: 'Shipped with Test Courier', link: `/#/order/${o.token}` }]);
  });
  it('tokens and messages are never readable from the website; opting out removes the device', async () => {
    for (const t of ['push_devices', 'push_outbox']) {
      expect(await err(as(null, (db) => db.query(`select * from public.${t}`)))).toBe('42501');
      expect(await err(as('owner', (db) => db.query(`select * from public.${t}`)))).toBe('42501');
    }
    const o = (await admin.query(`select public_token from public.orders o join public.push_devices d on d.order_id = o.id limit 1`)).rows[0].public_token;
    await as(null, (db) => db.query(`select public.push_unsubscribe($1, $2)`, [DEV, o]));
    expect(await as(null, async (db) => (await db.query(`select public.push_state($1, $2) as r`, [DEV, o])).rows[0].r)).toBe(false);
  });
});
