/**
 * WhatsApp alerts for the owner: nothing is queued until the owner turns them on; then a new order and a
 * shopper's UPI payment details each queue one alert; only the owner can switch them or send a test;
 * nobody can read the queue from the website.
 */
import { execFileSync } from 'node:child_process';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FIXTURE } from '../../src/domain/checkout.cases';

const DB = 'aurum_whatsapp_test';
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
    FIXTURE.necklace.effective_price_minor + 15000, `wa-${Date.now()}-${Math.random()}`,
  ])).rows[0].r as { order_number: string; token: string });
}
const box = async () => (await admin.query(`select kind from public.whatsapp_outbox order by id`)).rows.map((r) => r.kind);
const orderId = async (n: string) => (await admin.query(`select id from public.orders where order_number = $1`, [n])).rows[0].id;

beforeAll(async () => {
  execFileSync('scripts/db-reset.sh', [DB], { env: { ...process.env, PGHOST: conn.host, PGPORT: String(conn.port) }, stdio: 'pipe' });
  admin = new pg.Client(conn);
  await admin.connect();
  const cat = (await admin.query(`select id from public.product_categories where is_active and deleted_at is null order by display_order limit 1`)).rows[0].id;
  const f = FIXTURE.necklace;
  productId = (await admin.query(`insert into public.products (sku, slug, name, category_id, price_minor, tax_rate_bp, status) values ($1, 'wa-necklace', $2, $3, $4, $5, 'draft') returning id`,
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

const URL = 'https://abcdefghijklmnopqrst.supabase.co/functions/v1/wa-send';

describe('WhatsApp alerts', () => {
  it('queue nothing while off', async () => {
    await order();
    expect(await box()).toEqual([]);
  });

  it('only the owner can turn them on, with this project\'s sender address', async () => {
    expect(await as('pm', (c) => err(c.query(`select public.wa_set_enabled(true, $1)`, [URL])))).toBe('42501');
    expect(await as('customer', (c) => err(c.query(`select public.wa_set_enabled(true, $1)`, [URL])))).toBe('42501');
    expect(await as(null, (c) => err(c.query(`select public.wa_set_enabled(true, $1)`, [URL])))).not.toBe('ok');
    expect(await as('owner', (c) => err(c.query(`select public.wa_set_enabled(true, 'https://evil.example/x')`)))).toBe('22023');
    expect(await as('owner', (c) => err(c.query(`select public.wa_set_enabled(true, $1)`, [URL])))).toBe('ok');
    const st = await as('pm', async (c) => (await c.query(`select public.wa_status() as s`)).rows[0].s);
    expect(st).toMatchObject({ enabled: true, queued: 0, failed: 0 });
    expect(await as('customer', (c) => err(c.query(`select public.wa_status()`)))).toBe('42501');
  });

  it('a new order and the shopper\'s UPI payment details each queue one alert', async () => {
    await admin.query(`delete from public.whatsapp_outbox`);
    const o = await order();
    expect(await box()).toEqual(['new_order']);
    const id = await orderId(o.order_number);
    await admin.query(`update public.orders set payment_status = 'pending_verification' where id = $1`, [id]);
    await admin.query(`update public.orders set payment_status = 'pending_verification' where id = $1`, [id]); // already waiting: no second alert
    expect(await box()).toEqual(['new_order', 'payment_sent']);
  });

  it('a test goes only to the owner\'s own number, three at most waiting', async () => {
    await admin.query(`delete from public.whatsapp_outbox`);
    expect(await as('pm', (c) => err(c.query(`select public.wa_test()`)))).toBe('42501');
    for (let i = 0; i < 3; i++) expect(await as('owner', (c) => err(c.query(`select public.wa_test()`)))).toBe('ok');
    expect(await as('owner', (c) => err(c.query(`select public.wa_test()`)))).toBe('22023');
    expect(await box()).toEqual(['test', 'test', 'test']);
  });

  it('nobody on the website can read or send the queue', async () => {
    for (const who of [null, 'customer', 'owner'] as const) {
      expect(await as(who, (c) => err(c.query(`select * from public.whatsapp_outbox`)))).toBe('42501');
      expect(await as(who, (c) => err(c.query(`select * from public.wa_claim(10)`)))).toBe('42501');
      expect(await as(who, (c) => err(c.query(`select public.wa_failed(array[1]::bigint[], 'x')`)))).toBe('42501');
    }
  });

  it('turning them off clears what was waiting, so nothing old is sent later', async () => {
    expect(await as('owner', (c) => err(c.query(`select public.wa_set_enabled(false)`)))).toBe('ok');
    expect(await box()).toEqual([]);
    await order();
    expect(await box()).toEqual([]);
  });
});
