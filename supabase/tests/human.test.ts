/**
 * Bot protection: when switched on, new orders need a valid, unused, unexpired pass for the right purpose
 * (signed by the human-check Edge Function after Cloudflare Turnstile). Off by default (tests and demo).
 */
import { createHmac, randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FIXTURE } from '../../src/domain/checkout.cases';

const DB = 'aurum_human_test';
const conn = { host: process.env.PGHOST ?? '/tmp/pg', port: Number(process.env.PGPORT ?? 54329), user: 'postgres', database: DB };
const SECRET = 'test-secret-' + randomBytes(8).toString('hex');
let admin: pg.Client;
let productId = '';
let n = 0;

const pass = (purpose: string, secret = SECRET, ttl = 300) => {
  const nonce = randomBytes(16).toString('hex');
  const exp = Math.floor(Date.now() / 1000) + ttl;
  const sig = createHmac('sha256', secret).update(`${nonce}.${exp}.${purpose}`).digest('hex');
  return `${nonce}.${exp}.${purpose}.${sig}`;
};
async function place(header: string | null) {
  const c = new pg.Client(conn);
  await c.connect();
  try {
    await c.query(`set role anon`);
    await c.query(`select set_config('request.jwt.claims', '{"role":"anon"}', false), set_config('request.headers', $1, false)`, [JSON.stringify(header ? { 'x-human': header } : {})]);
    const r = (await c.query(`select public.place_order($1, $2, $3, $4, $5, 'cod') as r`, [
      JSON.stringify([{ product_id: productId, quantity: 1 }]), JSON.stringify({ full_name: 'Asha K', email: `h${++n}@example.com`, phone: '9876543210' }),
      JSON.stringify({ full_name: 'Asha K', phone: '9876543210', line1: '12 Temple Street', city: 'Madurai', state: 'Tamil Nadu', pincode: '625001' }),
      FIXTURE.necklace.effective_price_minor + 15000, `hk-${n}-${Date.now()}`,
    ])).rows[0].r;
    return r.ok ? 'ok' : r.reason;
  } catch (e) {
    return (e as Error).message.startsWith('human_check') ? 'robot' : (e as Error).message;
  } finally {
    await c.end();
  }
}

beforeAll(async () => {
  execFileSync('scripts/db-reset.sh', [DB], { env: { ...process.env, PGHOST: conn.host, PGPORT: String(conn.port) }, stdio: 'pipe' });
  admin = new pg.Client(conn);
  await admin.connect();
  const cat = (await admin.query(`select id from public.product_categories where is_active and deleted_at is null order by display_order limit 1`)).rows[0].id;
  const f = FIXTURE.necklace;
  productId = (await admin.query(`insert into public.products (sku, slug, name, category_id, price_minor, tax_rate_bp, status) values ($1, 'hk-necklace', $2, $3, $4, $5, 'draft') returning id`,
    [f.sku, f.name, cat, f.effective_price_minor, f.tax_rate_bp])).rows[0].id;
  await admin.query(`insert into public.product_images (product_id, url, kind) values ($1, 'images/products/test.webp', 'main')`, [productId]);
  await admin.query(`update public.products set status = 'active' where id = $1`, [productId]);
  await admin.query(`update public.inventory set on_hand = 100 where product_id = $1`, [productId]);
  await admin.query(`update public.checkout_settings set cod_enabled = true, checkout_enabled = true, shipping_fee_minor = 15000 where id = 1`);
}, 90_000);
afterAll(async () => { await admin?.end(); });

describe('bot protection', () => {
  it('is off until switched on', async () => {
    expect(await place(null)).toBe('ok');
  });
  it('when on, needs a valid pass for orders, once, unexpired, for this purpose, signed with the secret', async () => {
    await admin.query(`insert into private.settings values ('human_secret', $1) on conflict (key) do update set value = excluded.value`, [SECRET]);
    await admin.query(`update private.settings set value = 'true' where key = 'human_check_required'`);
    expect(await place(null)).toBe('robot');
    expect(await place('nonsense')).toBe('robot');
    expect(await place(pass('review'))).toBe('robot');
    expect(await place(pass('order', 'wrong-secret'))).toBe('robot');
    expect(await place(pass('order', SECRET, -10))).toBe('robot');
    const p = pass('order');
    expect(await place(p)).toBe('ok');
    expect(await place(p)).toBe('robot'); // replay
  });
  it('the secret and settings are out of reach of the website', async () => {
    const c = new pg.Client(conn);
    await c.connect();
    await c.query('set role anon');
    await expect(c.query('select * from private.settings')).rejects.toThrow();
    await expect(c.query(`select public.human_ok('order')`)).rejects.toThrow();
    await c.end();
  });
});
