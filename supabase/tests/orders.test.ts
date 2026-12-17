/**
 * Phase 4.3: placing orders, order numbers, stock holds and who may see or move an order.
 */
import { execFileSync } from 'node:child_process';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FIXTURE } from '../../src/domain/checkout.cases';
import type { Key } from '../../src/domain/checkout.cases';

const DB = 'aurum_orders_test';
const conn = { host: process.env.PGHOST ?? '/tmp/pg', port: Number(process.env.PGPORT ?? 54329), user: 'postgres', database: DB };
let admin: pg.Client;
const ids = {} as Record<Key, string>;
const users: Record<string, string> = {};
const year = Number(new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', year: 'numeric' }).format(new Date()));
let keyN = 0;
const key = () => `test-key-${++keyN}-${Date.now()}`;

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
const contact = { full_name: 'Asha K', email: 'asha@example.com', phone: '+91 98765 43210' };
const address = { label: 'Home', full_name: 'Asha K', phone: '9876543210', line1: '12 Temple Street', line2: '', landmark: '', city: 'Madurai', district: '', state: 'Tamil Nadu', pincode: '625001' };
const total = (items: [Key, number][]) => items.reduce((n, [k, q]) => n + FIXTURE[k].effective_price_minor * q, 0) + 15_000;
async function place(who: string | null, items: [Key, number][], opts: { expected?: number; k?: string; contact?: object; address?: object; method?: string } = {}) {
  return as(who, async (db) => (await db.query(`select public.place_order($1, $2, $3, $4, $5, $6) as r`, [
    JSON.stringify(items.map(([k, q]) => ({ product_id: ids[k], quantity: q }))),
    JSON.stringify(opts.contact ?? contact), JSON.stringify(opts.address ?? address), opts.expected ?? total(items), opts.k ?? key(), opts.method ?? 'upi_manual',
  ])).rows[0].r);
}
const stock = async (k: Key) => (await admin.query(`select on_hand, reserved from public.inventory where product_id = $1 and variant_id is null`, [ids[k]])).rows[0];
const orderId = async (number: string) => (await admin.query(`select id from public.orders where order_number = $1`, [number])).rows[0].id as string;

beforeAll(async () => {
  execFileSync('scripts/db-reset.sh', [DB], { env: { ...process.env, PGHOST: conn.host, PGPORT: String(conn.port) }, stdio: 'pipe' });
  admin = new pg.Client(conn);
  await admin.connect();
  const cat = (await admin.query(`select id from public.product_categories where is_active and deleted_at is null order by display_order limit 1`)).rows[0].id;
  for (const [k, f] of Object.entries(FIXTURE) as [Key, (typeof FIXTURE)[Key]][]) {
    const { rows } = await admin.query(`insert into public.products (sku, slug, name, category_id, price_minor, tax_rate_bp, made_to_order, status) values ($1, $2, $3, $4, $5, $6, $7, 'draft') returning id`,
      [f.sku, `test-${k}`, f.name, cat, f.effective_price_minor, f.tax_rate_bp, f.made_to_order]);
    ids[k] = rows[0].id;
    await admin.query(`insert into public.product_images (product_id, url, kind) values ($1, 'images/products/test.webp', 'main')`, [ids[k]]);
    await admin.query(`update public.products set status = 'active' where id = $1`, [ids[k]]);
    await admin.query(`update public.inventory set on_hand = $2 where product_id = $1 and variant_id is null`, [ids[k], f.available]);
  }
  await admin.query(`update public.inventory set on_hand = 20 where product_id = $1`, [ids.necklace]);
  await admin.query(`update public.checkout_settings set upi_enabled = true, upi_id = 'shop@okhdfcbank', cod_enabled = true, checkout_enabled = true, shipping_fee_minor = 15000, order_prefix = 'EL' where id = 1`);
  for (const who of ['shopper', 'other', 'owner', 'stock', 'pm', 'viewer']) {
    const { rows } = await admin.query(`insert into auth.users (email) values ($1) returning id`, [`${who}@test.local`]);
    users[who] = rows[0].id;
  }
  await admin.query(`insert into public.user_roles (user_id, role) values ($1, 'owner'), ($2, 'inventory_manager'), ($3, 'product_manager'), ($4, 'viewer')`, [users.owner, users.stock, users.pm, users.viewer]);
}, 90_000);
afterAll(async () => {
  await admin?.end();
});

describe('placing an order', () => {
  it('a guest order gets a number, an unguessable link and holds the stock', async () => {
    const before = await stock('ring');
    const r = await place(null, [['ring', 1], ['necklace', 1]]);
    expect(r.ok).toBe(true);
    expect(r.order_number).toBe(`EL-${year}-000001`);
    expect(r.token).toMatch(/^[0-9a-f]{48}$/);
    expect(await stock('ring')).toEqual({ on_hand: before.on_hand, reserved: before.reserved + 1 });
    const o = (await admin.query(`select status, payment_status, total_minor::int as total_minor, user_id, reservation_expires_at > now() as held from public.orders where order_number = $1`, [r.order_number])).rows[0];
    expect(o).toEqual({ status: 'pending_payment', payment_status: 'unpaid', total_minor: total([['ring', 1], ['necklace', 1]]), user_id: null, held: true });
  });

  it('a double tap makes one order', async () => {
    const k = key();
    const a = await place(null, [['necklace', 1]], { k });
    const b = await place(null, [['necklace', 1]], { k });
    expect(b).toEqual(a);
    expect((await admin.query(`select count(*)::int as n from public.orders where idempotency_key = $1`, [k])).rows[0].n).toBe(1);
  });

  it('refuses when the total the shopper saw is not the real total', async () => {
    const before = await stock('necklace');
    const r = await place(null, [['necklace', 1]], { expected: 100 });
    expect(r).toMatchObject({ ok: false, reason: 'total_changed' });
    expect(r.quote.total_minor).toBe(total([['necklace', 1]]));
    expect(await stock('necklace')).toEqual(before);
  });

  it('refuses pieces that are no longer in stock', async () => {
    const r = await place('other', [['ring', 2]]);
    expect(r).toMatchObject({ ok: false, reason: 'quote' });
    expect(r.quote.lines[0].problem).toBe('not_enough_stock');
  });

  it('checks the contact and address on the server', async () => {
    const r = await place(null, [['necklace', 1]], { contact: { ...contact, email: 'nope' }, address: { ...address, pincode: '012345' } });
    expect(r).toMatchObject({ ok: false, reason: 'invalid' });
    expect(Object.keys(r.fields)).toEqual(expect.arrayContaining(['email', 'address.pincode']));
  });

  it('made-to-order pieces can be ordered without stock and hold nothing', async () => {
    const r = await place(null, [['bespoke', 1]], { contact: { ...contact, email: 'bespoke@example.com' } });
    expect(r.ok).toBe(true);
    const it_ = (await admin.query(`select reserved_qty from public.order_items i join public.orders o on o.id = i.order_id where o.order_number = $1`, [r.order_number])).rows[0];
    expect(it_.reserved_qty).toBe(0);
  });

  it('a signed-in customer’s email comes from their login', async () => {
    const r = await place('shopper', [['necklace', 1]], { contact: { ...contact, email: 'someone-else@example.com' } });
    expect(r.ok).toBe(true);
    const o = (await admin.query(`select contact_email, user_id from public.orders where order_number = $1`, [r.order_number])).rows[0];
    expect(o).toEqual({ contact_email: 'shopper@test.local', user_id: users.shopper });
  });

  it('limits unpaid orders per shopper', async () => {
    const c = { ...contact, email: 'spam@example.com' };
    for (let i = 0; i < 3; i++) expect((await place(null, [['necklace', 1]], { contact: c })).ok).toBe(true);
    expect(await place(null, [['necklace', 1]], { contact: c })).toMatchObject({ ok: false, reason: 'too_many_pending' });
  });
});

describe('two shoppers, one last piece', () => {
  it('only one of them gets it', async () => {
    await admin.query(`update public.inventory set on_hand = reserved + 1 where product_id = $1 and variant_id is null`, [ids.ring]);
    const [a, b] = await Promise.all([
      place(null, [['ring', 1]], { contact: { ...contact, email: 'first@example.com' } }),
      place(null, [['ring', 1]], { contact: { ...contact, email: 'second@example.com' } }),
    ]);
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
    const lost = a.ok ? b : a;
    expect(['quote', 'stock_changed']).toContain(lost.reason);
    const s = await stock('ring');
    expect(s.reserved).toBe(s.on_hand);
  });
});

describe('who can see an order', () => {
  it('visitors only through the order link; the order number alone opens nothing', async () => {
    const r = await place(null, [['necklace', 1]], { contact: { ...contact, email: 'link@example.com' } });
    await as(null, async (db) => {
      expect(await code(db, `select * from public.orders`)).toBe('42501');
      const o = (await db.query(`select public.get_order($1) as o`, [r.token])).rows[0].o;
      expect(o.order_number).toBe(r.order_number);
      expect(o).not.toHaveProperty('id');
      expect((await db.query(`select public.get_order($1) as o`, [r.order_number])).rows[0].o).toBeNull();
      expect((await db.query(`select public.get_order($1) as o`, ['0'.repeat(48)])).rows[0].o).toBeNull();
    });
  });
  it('customers see only their own orders', async () => {
    await as('shopper', async (db) => {
      const rows = (await db.query(`select contact_email from public.orders`)).rows;
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.every((x) => x.contact_email === 'shopper@test.local')).toBe(true);
      expect(await code(db, `update public.orders set payment_status = 'paid'`)).toBe('42501');
    });
    await as('other', async (db) => expect((await db.query(`select count(*)::int as n from public.orders`)).rows[0].n).toBe(0));
  });
  it('product managers do not see customers’ orders; viewers read but cannot change them', async () => {
    await as('pm', async (db) => expect((await db.query(`select count(*)::int as n from public.orders`)).rows[0].n).toBe(0));
    const id = (await admin.query(`select id from public.orders limit 1`)).rows[0].id;
    await as('viewer', async (db) => {
      expect((await db.query(`select count(*)::int as n from public.orders`)).rows[0].n).toBeGreaterThan(0);
      expect(await code(db, `select public.set_order_status($1, 'confirmed', '')`, [id])).toBe('42501');
    });
  });
  it('nobody can mark an order paid through the API', async () => {
    await as('owner', async (db) => expect(await code(db, `update public.orders set payment_status = 'paid'`)).toBe('42501'));
  });
});

describe('staff-only functions', () => {
  it('visitors can call only the shop functions: price a bag, place an order, open it by its link, send UPI payment details', async () => {
    const { rows } = await admin.query(`select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')
        and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e') order by 1`);
    expect(rows.map((r) => r.proname)).toEqual(['can_upload_payment_proof', 'count_tryon', 'get_invoice', 'get_order', 'place_order', 'push_state', 'push_subscribe_order', 'push_unsubscribe', 'quote_cart', 'request_return', 'return_info', 'submit_payment_proof']);
  });
  it('visitors cannot call them at all', async () => {
    const id = (await admin.query(`select id from public.orders limit 1`)).rows[0].id;
    await as(null, async (db) => {
      expect(await code(db, `select public.set_order_status($1, 'confirmed', '')`, [id])).toBe('42501');
      expect(await code(db, `select public.admin_order($1)`, [id])).toBe('42501');
      expect(await code(db, `select public.order_json($1, true)`, [id])).toBe('42501');
    });
  });
});

describe('moving an order along', () => {
  it('follows the allowed steps; cancelling needs a reason and releases the pieces', async () => {
    const r = await place(null, [['necklace', 2]], { contact: { ...contact, email: 'cancel@example.com' } });
    const id = await orderId(r.order_number);
    const held = await stock('necklace');
    await as('stock', async (db) => {
      expect(await code(db, `select public.set_order_status($1, 'shipped', '')`, [id])).toBe('22023');
      expect(await code(db, `select public.set_order_status($1, 'cancelled', '')`, [id])).toBe('22023');
      expect(await code(db, `select public.set_order_status($1, 'cancelled', 'Customer asked to cancel')`, [id])).toBe('ok');
    });
    expect(await stock('necklace')).toEqual({ on_hand: held.on_hand, reserved: held.reserved - 2 });
    const ev = (await admin.query(`select kind, to_status, note from public.order_events where order_id = $1 order by at`, [id])).rows;
    expect(ev.map((e) => e.to_status)).toEqual(['pending_payment', 'cancelled']);
  });
  it('shipping takes the held pieces out of stock', async () => {
    const r = await place(null, [['necklace', 1]], { contact: { ...contact, email: 'ship@example.com' } });
    const id = await orderId(r.order_number);
    const held = await stock('necklace');
    await as('owner', async (db) => {
      for (const s of ['confirmed', 'packed']) expect(await code(db, `select public.set_order_status($1, $2, '')`, [id, s])).toBe('ok');
      // shipping needs courier details (Phase 4.6)
      const courier = (await db.query(`select id from public.couriers where name = 'India Post'`)).rows[0].id;
      expect(await code(db, `select public.save_shipment($1, $2, 'EE123456789IN', null, '')`, [id, courier])).toBe('ok');
      expect(await code(db, `select public.set_order_status($1, 'delivered', '')`, [id])).toBe('ok');
      expect(await code(db, `select public.set_order_status($1, 'cancelled', 'too late')`, [id])).toBe('22023');
    });
    expect(await stock('necklace')).toEqual({ on_hand: held.on_hand - 1, reserved: held.reserved - 1 });
    const txn = (await admin.query(`select txn_type, quantity from public.inventory_transactions where product_id = $1 order by created_at desc limit 1`, [ids.necklace])).rows[0];
    expect(txn).toEqual({ txn_type: 'sold', quantity: -1 });
  });
  it('unpaid orders expire and give their pieces back', async () => {
    const r = await place(null, [['necklace', 1]], { contact: { ...contact, email: 'late@example.com' } });
    const id = await orderId(r.order_number);
    const held = await stock('necklace');
    await admin.query(`update public.orders set reservation_expires_at = now() - interval '1 minute' where id = $1`, [id]);
    await as('owner', async (db) => expect((await db.query(`select public.expire_unpaid_orders() as n`)).rows[0].n).toBeGreaterThanOrEqual(1));
    expect(await stock('necklace')).toEqual({ on_hand: held.on_hand, reserved: held.reserved - 1 });
    const o = (await admin.query(`select status, cancel_reason from public.orders where id = $1`, [id])).rows[0];
    expect(o).toEqual({ status: 'cancelled', cancel_reason: 'Payment was not received in time' });
  });
});
