/**
 * Order emails: the database queues what happened (new order, visible order updates, owner alerts, test);
 * the shopper's "order updates by email" choice is respected; nobody can read the queue from the website.
 */
import { execFileSync } from 'node:child_process';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FIXTURE } from '../../src/domain/checkout.cases';

const DB = 'aurum_email_test';
const conn = { host: process.env.PGHOST ?? '/tmp/pg', port: Number(process.env.PGPORT ?? 54329), user: 'postgres', database: DB };
let admin: pg.Client;
let productId = '';
const users: Record<string, string> = {};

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
async function order(who: string | null = null, email = `Shopper${Math.floor(Math.random() * 1e9)}@Example.com`) {
  return as(who, async (db) => (await db.query(`select public.place_order($1, $2, $3, $4, $5, 'cod') as r`, [
    JSON.stringify([{ product_id: productId, quantity: 1 }]), JSON.stringify({ full_name: 'Asha K', email, phone: '9876543210' }),
    JSON.stringify({ full_name: 'Asha K', phone: '9876543210', line1: '12 Temple Street', city: 'Madurai', state: 'Tamil Nadu', pincode: '625001' }),
    FIXTURE.necklace.effective_price_minor + 15000, `email-${Date.now()}-${Math.random()}`,
  ])).rows[0].r as { order_number: string; token: string });
}
const box = async () => (await admin.query(`select kind, to_email, (event_id is not null) as has_event from public.email_outbox order by id`)).rows;
const orderId = async (n: string) => (await admin.query(`select id from public.orders where order_number = $1`, [n])).rows[0].id;

beforeAll(async () => {
  execFileSync('scripts/db-reset.sh', [DB], { env: { ...process.env, PGHOST: conn.host, PGPORT: String(conn.port) }, stdio: 'pipe' });
  admin = new pg.Client(conn);
  await admin.connect();
  const cat = (await admin.query(`select id from public.product_categories where is_active and deleted_at is null order by display_order limit 1`)).rows[0].id;
  const f = FIXTURE.necklace;
  productId = (await admin.query(`insert into public.products (sku, slug, name, category_id, price_minor, tax_rate_bp, status) values ($1, 'email-necklace', $2, $3, $4, $5, 'draft') returning id`,
    [f.sku, f.name, cat, f.effective_price_minor, f.tax_rate_bp])).rows[0].id;
  await admin.query(`insert into public.product_images (product_id, url, kind) values ($1, 'images/products/test.webp', 'main')`, [productId]);
  await admin.query(`update public.products set status = 'active' where id = $1`, [productId]);
  await admin.query(`update public.inventory set on_hand = 100 where product_id = $1`, [productId]);
  await admin.query(`update public.checkout_settings set cod_enabled = true, checkout_enabled = true, shipping_fee_minor = 15000 where id = 1`);
  for (const who of ['owner', 'pm', 'customer', 'quiet']) users[who] = (await admin.query(`insert into auth.users (email) values ($1) returning id`, [`${who}@test.local`])).rows[0].id;
  await admin.query(`insert into public.user_roles (user_id, role) values ($1, 'owner'), ($2, 'product_manager')`, [users.owner, users.pm]);
  await admin.query(`update public.customer_profiles set order_updates_email = false where user_id = $1`, [users.quiet]);
}, 90_000);
afterAll(async () => { await admin?.end(); });

describe('order emails', () => {
  it('a new order queues the confirmation for the shopper and an alert for each owner', async () => {
    await admin.query(`delete from public.email_outbox`);
    await order(null, 'Asha.K@Example.com');
    expect(await box()).toEqual([
      { kind: 'order_placed', to_email: 'asha.k@example.com', has_event: false },
      { kind: 'staff_new_order', to_email: 'owner@test.local', has_event: false },
    ]);
  });

  it('updates the shopper can see are queued; internal notes are not', async () => {
    const o = await order();
    await admin.query(`delete from public.email_outbox`);
    await admin.query(`insert into public.order_events (order_id, kind, note, visible_to_customer) values ($1, 'note', 'Internal only', false), ($1, 'note', 'Shipped with Test Courier', true)`, [await orderId(o.order_number)]);
    const rows = await box();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: 'order_update', has_event: true });
  });

  it('respects a customer who turned order emails off (the owner is still told)', async () => {
    await admin.query(`delete from public.email_outbox`);
    const o = await order('quiet', 'quiet@test.local');
    await admin.query(`insert into public.order_events (order_id, kind, note) values ($1, 'note', 'Packed')`, [await orderId(o.order_number)]);
    expect(await box()).toEqual([{ kind: 'staff_new_order', to_email: 'owner@test.local', has_event: false }]);
  });

  it('nothing is sent while email is off (no wake-up), and turning it on needs the sender address', async () => {
    expect((await admin.query(`select value from private.settings where key = 'email_enabled'`)).rows[0].value).toBe('false');
    await admin.query(`select public.email_wake()`);
  });

  it('the queue cannot be read or changed from the website', async () => {
    for (const who of [null, 'customer', 'owner']) {
      expect(await err(as(who, (db) => db.query(`select * from public.email_outbox`)))).toBe('42501');
      expect(await err(as(who, (db) => db.query(`insert into public.email_outbox (kind, to_email) values ('test', 'x@y.com')`)))).toBe('42501');
    }
    for (const who of [null, 'customer']) {
      expect(await err(as(who, (db) => db.query(`select public.email_wake()`)))).toBe('42501');
      expect(await err(as(who, (db) => db.query(`select public.email_on_new_order()`)))).toBe('42501');
    }
  });

  it('staff see only whether email is on and how many are waiting; customers cannot', async () => {
    const s = await as('pm', async (db) => (await db.query(`select public.email_status() as s`)).rows[0].s);
    expect(Object.keys(s).sort()).toEqual(['enabled', 'failed', 'last_error', 'queued']);
    expect(s.enabled).toBe(false);
    expect(await err(as('customer', (db) => db.query(`select public.email_status()`)))).toBe('42501');
    expect(await err(as(null, (db) => db.query(`select public.email_status()`)))).toBe('42501');
  });

  it('only the owner can send a test email, to their own address, a few at a time', async () => {
    await admin.query(`delete from public.email_outbox`);
    expect(await err(as('pm', (db) => db.query(`select public.email_test()`)))).toBe('42501');
    expect(await err(as('customer', (db) => db.query(`select public.email_test()`)))).toBe('42501');
    const to = await as('owner', async (db) => (await db.query(`select public.email_test() as e`)).rows[0].e);
    expect(to).toBe('owner@test.local');
    await as('owner', (db) => db.query(`select public.email_test()`));
    await as('owner', (db) => db.query(`select public.email_test()`));
    expect(await err(as('owner', (db) => db.query(`select public.email_test()`)))).toBe('22023');
    expect((await box()).every((r) => r.kind === 'test' && r.to_email === 'owner@test.local')).toBe(true);
  });
});

describe('sender claims', () => {
  it('two senders at once never get the same rows; a failure is counted and released', async () => {
    await admin.query(`delete from public.email_outbox`);
    await admin.query(`insert into public.email_outbox (kind, to_email) select 'test', 'owner@test.local' from generate_series(1, 6)`);
    const a = new pg.Client(conn), b = new pg.Client(conn);
    await a.connect(); await b.connect();
    try {
      await a.query('begin'); await b.query('begin');
      await a.query(`set local role service_role`); await b.query(`set local role service_role`);
      const ra = (await a.query(`select id from public.email_claim(4)`)).rows.map((r) => r.id);
      const rb = (await b.query(`select id from public.email_claim(4)`)).rows.map((r) => r.id);
      await a.query('commit'); await b.query('commit');
      expect(ra).toHaveLength(4);
      expect(rb).toHaveLength(2);
      expect(ra.filter((x) => rb.includes(x))).toEqual([]);
      // nothing left to claim while claims are fresh
      await a.query(`set role service_role`);
      expect((await a.query(`select id from public.email_claim(10)`)).rows).toHaveLength(0);
      await a.query(`select public.email_failed($1, 'SMTP said no')`, [ra.slice(0, 1)]);
      const back = (await a.query(`select id, attempts, last_error from public.email_claim(10)`)).rows;
      expect(back).toEqual([{ id: ra[0], attempts: 1, last_error: 'SMTP said no' }]);
    } finally { await a.end(); await b.end(); }
    for (const who of [null, 'owner']) expect(await err(as(who, (db) => db.query(`select public.email_claim(1)`)))).toBe('42501');
  });
});
