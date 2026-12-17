/**
 * Phase 4.6: shipping with courier details, the store's tracking updates, and queued customer messages.
 */
import { execFileSync } from 'node:child_process';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FIXTURE } from '../../src/domain/checkout.cases';

const DB = 'aurum_shipping_test';
const conn = { host: process.env.PGHOST ?? '/tmp/pg', port: Number(process.env.PGPORT ?? 54329), user: 'postgres', database: DB };
let admin: pg.Client;
let productId = '';
const users: Record<string, string> = {};
let n = 0;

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
async function cod(who: string | null = null) {
  const r = await as(who, async (db) => (await db.query(`select public.place_order($1, $2, $3, $4, $5, 'cod') as r`, [
    JSON.stringify([{ product_id: productId, quantity: 1 }]), JSON.stringify({ full_name: 'Asha K', email: `s${++n}@example.com`, phone: '9876543210' }),
    JSON.stringify({ full_name: 'Asha K', phone: '9876543210', line1: '12 Temple Street', city: 'Madurai', state: 'Tamil Nadu', pincode: '625001' }),
    FIXTURE.necklace.effective_price_minor + 15000, `ship-key-${n}-${Date.now()}`,
  ])).rows[0].r);
  const id = (await admin.query(`select id from public.orders where order_number = $1`, [r.order_number])).rows[0].id as string;
  return { ...r, id };
}
const courier = async (name: string) => (await admin.query(`select id from public.couriers where name = $1`, [name])).rows[0].id as string;
const kinds = async (id: string) => (await admin.query(`select kind, status from public.notifications where order_id = $1 order by created_at`, [id])).rows;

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
  await admin.query(`update public.inventory set on_hand = 50 where product_id = $1`, [productId]);
  await admin.query(`update public.checkout_settings set cod_enabled = true, checkout_enabled = true, shipping_fee_minor = 15000 where id = 1`);
  await admin.query(`update public.couriers set tracking_url_template = 'https://track.example/awb/{awb}' where name = 'Blue Dart'`);
  for (const who of ['owner', 'stock', 'pm', 'shopper', 'quiet']) {
    const { rows } = await admin.query(`insert into auth.users (email, raw_user_meta_data) values ($1, '{}') returning id`, [`${who}@test.local`]);
    users[who] = rows[0].id;
  }
  await admin.query(`insert into public.user_roles (user_id, role) values ($1, 'owner'), ($2, 'inventory_manager'), ($3, 'product_manager')`, [users.owner, users.stock, users.pm]);
  await admin.query(`update public.customer_profiles set order_updates_email = false where user_id = $1`, [users.quiet]);
}, 90_000);
afterAll(async () => {
  await admin?.end();
});

describe('shipping', () => {
  it('a packed order ships only with a courier and tracking number; the link uses the owner’s courier page', async () => {
    const o = await cod();
    await as('stock', async (db) => {
      await db.query(`select public.set_order_status($1, 'packed', '')`, [o.id]);
      expect(await code(db, `select public.set_order_status($1, 'shipped', '')`, [o.id])).toBe('22023');
      expect(await code(db, `select public.save_shipment($1, $2, '', null, '')`, [o.id, await courier('Blue Dart')])).toBe('22023');
      expect(await code(db, `select public.save_shipment($1, $2, 'bad awb!', null, '')`, [o.id, await courier('Blue Dart')])).toBe('22023');
      expect(await code(db, `select public.save_shipment($1, $2, 'bd123456789in', current_date + 3, '')`, [o.id, await courier('Blue Dart')])).toBe('ok');
    });
    const view = await as(null, async (db) => (await db.query(`select public.get_order($1) as o`, [o.token])).rows[0].o);
    expect(view.status).toBe('shipped');
    expect(view.shipment).toMatchObject({ courier: 'Blue Dart', tracking_number: 'BD123456789IN', tracking_url: 'https://track.example/awb/BD123456789IN' });
    expect(view.shipment).not.toHaveProperty('courier_id', expect.anything());
  });

  it('couriers without a tracking page get no link; hand delivery needs no tracking number', async () => {
    const a = await cod();
    const b = await cod();
    await as('owner', async (db) => {
      for (const id of [a.id, b.id]) await db.query(`select public.set_order_status($1, 'packed', '')`, [id]);
      await db.query(`select public.save_shipment($1, $2, 'DT1234567', null, '')`, [a.id, await courier('DTDC')]);
      expect(await code(db, `select public.save_shipment($1, $2, '', null, 'Delivered by our staff')`, [b.id, await courier('Hand delivery by the store')])).toBe('ok');
    });
    const sa = (await admin.query(`select tracking_url from public.shipments where order_id = $1`, [a.id])).rows[0];
    expect(sa.tracking_url).toBeNull();
  });

  it('the store adds its own updates; delivery is recorded', async () => {
    const o = await cod();
    await as('stock', async (db) => {
      await db.query(`select public.set_order_status($1, 'packed', '')`, [o.id]);
      expect(await code(db, `select public.add_tracking_update($1, 'out_for_delivery', '')`, [o.id])).toBe('22023');
      await db.query(`select public.save_shipment($1, $2, 'EK1234567', null, '')`, [o.id, await courier('Ekart')]);
      expect(await code(db, `select public.add_tracking_update($1, 'teleported', '')`, [o.id])).toBe('22023');
      expect(await code(db, `select public.add_tracking_update($1, 'out_for_delivery', 'Courier called the customer')`, [o.id])).toBe('ok');
      await db.query(`select public.set_order_status($1, 'delivered', '')`, [o.id]);
    });
    const view = await as(null, async (db) => (await db.query(`select public.get_order($1) as o`, [o.token])).rows[0].o);
    expect(view.events.map((e: { note: string }) => e.note)).toContain('Out for delivery: Courier called the customer');
    expect(view.shipment.delivered_at).not.toBeNull();
  });

  it('only order staff can ship; customers cannot read shipments of others', async () => {
    const o = await cod('shopper');
    await as('pm', async (db) => expect(await code(db, `select public.save_shipment($1, $2, 'BD123456789', null, '')`, [o.id, await courier('Blue Dart')])).toBe('42501'));
    await as('stock', async (db) => {
      await db.query(`select public.set_order_status($1, 'packed', '')`, [o.id]);
      await db.query(`select public.save_shipment($1, $2, 'BD123456789', null, '')`, [o.id, await courier('Blue Dart')]);
    });
    await as('shopper', async (db) => expect((await db.query(`select count(*)::int as n from public.shipments`)).rows[0].n).toBe(1));
    await as('quiet', async (db) => expect((await db.query(`select count(*)::int as n from public.shipments`)).rows[0].n).toBe(0));
    await as(null, async (db) => expect(await code(db, `select * from public.shipments`)).toBe('42501'));
    await as('shopper', async (db) => expect(await code(db, `select * from public.couriers`)).not.toBe('error'));
  });

  it('only the owner manages couriers, and tracking pages must be https with {awb}', async () => {
    await as('stock', async (db) => expect((await db.query(`update public.couriers set is_active = false where name = 'DTDC'`)).rowCount).toBe(0));
    await as('owner', async (db) => {
      expect(await code(db, `insert into public.couriers (name, tracking_url_template) values ('Test Courier', 'http://x.example/{awb}')`)).toBe('23514');
      expect(await code(db, `insert into public.couriers (name, tracking_url_template) values ('Test Courier', 'https://x.example/track')`)).toBe('23514');
      expect(await code(db, `insert into public.couriers (name, tracking_url_template) values ('Test Courier', 'https://x.example/t?awb={awb}')`)).toBe('ok');
    });
  });
});

describe('customer messages', () => {
  it('are queued for each step, and skipped for customers who turned order emails off', async () => {
    const o = await cod();
    await as('owner', async (db) => {
      await db.query(`select public.set_order_status($1, 'packed', '')`, [o.id]);
      await db.query(`select public.save_shipment($1, $2, 'BD123456789', null, '')`, [o.id, await courier('Blue Dart')]);
      await db.query(`select public.add_tracking_update($1, 'in_transit', '')`, [o.id]);
      await db.query(`select public.set_order_status($1, 'delivered', '')`, [o.id]);
      await db.query(`select public.confirm_payment($1, '', true, '')`, [o.id]);
    });
    expect((await kinds(o.id)).map((k) => k.kind)).toEqual(['order_placed', 'order_shipped', 'tracking_update', 'order_delivered', 'payment_received']);

    const q = await cod('quiet');
    expect(await kinds(q.id)).toEqual([{ kind: 'order_placed', status: 'skipped' }]);
  });
  it('staff mark them sent; others cannot see or change them', async () => {
    const o = await cod();
    const id = (await admin.query(`select id from public.notifications where order_id = $1`, [o.id])).rows[0].id;
    await as('pm', async (db) => {
      expect((await db.query(`select count(*)::int as n from public.notifications`)).rows[0].n).toBe(0);
      expect(await code(db, `select public.mark_notification_sent($1, 'email')`, [id])).toBe('42501');
    });
    await as('shopper', async (db) => expect((await db.query(`select count(*)::int as n from public.notifications`)).rows[0].n).toBe(0));
    await as('stock', async (db) => {
      expect(await code(db, `select public.mark_notification_sent($1, 'pigeon')`, [id])).toBe('22023');
      expect(await code(db, `select public.mark_notification_sent($1, 'whatsapp')`, [id])).toBe('ok');
      expect(await code(db, `select public.mark_notification_sent($1, 'whatsapp')`, [id])).toBe('22023');
      expect(await code(db, `insert into public.notifications (order_id, kind, to_email, to_phone) values ($1, 'order_placed', 'x@y.z', '9876543210')`, [o.id])).toBe('42501');
    });
  });
});
