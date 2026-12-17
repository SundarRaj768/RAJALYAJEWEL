/**
 * Phase 4.7c: reviews. Verified buyers only (signed in + delivered order with the piece), held for approval,
 * the public sees published reviews without any personal details, and staff cannot write them.
 */
import { execFileSync } from 'node:child_process';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FIXTURE } from '../../src/domain/checkout.cases';

const DB = 'aurum_reviews_test';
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
async function err(p: Promise<unknown>) {
  try { await p; return 'ok'; } catch (e) { return (e as { code?: string }).code ?? 'error'; }
}
const state = (who: string) => as(who, async (db) => (await db.query(`select public.review_state($1) as s`, [productId])).rows[0].s);
const submit = (who: string, rating: number, body: string, title = '') =>
  as(who, (db) => db.query(`select public.submit_review($1, $2, $3, $4)`, [productId, rating, title, body]));

async function orderFor(who: string) {
  const f = FIXTURE.necklace;
  const r = await as(who, async (db) => (await db.query(`select public.place_order($1, $2, $3, $4, $5, 'cod') as r`, [
    JSON.stringify([{ product_id: productId, quantity: 1 }]), JSON.stringify({ full_name: 'Priya Sundar', email: 'x@example.com', phone: '9876543210' }),
    JSON.stringify({ full_name: 'Priya Sundar', phone: '9876543210', line1: '12 Temple Street', city: 'Madurai', state: 'Tamil Nadu', pincode: '625001' }),
    f.effective_price_minor + 15000, `rv-${++n}-${Date.now()}`,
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
  productId = (await admin.query(`insert into public.products (sku, slug, name, category_id, price_minor, tax_rate_bp, status) values ($1, 'rv-necklace', $2, $3, $4, $5, 'draft') returning id`,
    [f.sku, f.name, cat, f.effective_price_minor, f.tax_rate_bp])).rows[0].id;
  await admin.query(`insert into public.product_images (product_id, url, kind) values ($1, 'images/products/test.webp', 'main')`, [productId]);
  await admin.query(`update public.products set status = 'active' where id = $1`, [productId]);
  await admin.query(`update public.inventory set on_hand = 100 where product_id = $1`, [productId]);
  await admin.query(`update public.checkout_settings set cod_enabled = true, checkout_enabled = true, shipping_fee_minor = 15000 where id = 1`);
  for (const [who, name] of [['priya', 'Priya Sundar'], ['ravi', 'Ravi'], ['owner', 'Owner'], ['pm', 'PM'], ['stock', 'Stock']]) {
    users[who] = (await admin.query(`insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id`, [`${who}@test.local`, { full_name: name }])).rows[0].id;
  }
  await admin.query(`insert into public.user_roles (user_id, role) values ($1, 'owner'), ($2, 'product_manager'), ($3, 'inventory_manager')`, [users.owner, users.pm, users.stock]);
}, 90_000);
afterAll(async () => { await admin?.end(); });

describe('reviews', () => {
  it('only a customer whose order with the piece was delivered can write one', async () => {
    expect(await err(as(null, (db) => db.query(`select public.review_state($1)`, [productId])))).toBe('42501');
    expect((await state('priya')).state).toBe('not_bought');
    const num = await orderFor('priya');
    expect((await state('priya')).state).toBe('not_bought'); // placed, not delivered
    expect(await err(submit('priya', 5, 'Beautiful finish and quick delivery.'))).toBe('42501');
    await admin.query(`update public.orders set status = 'delivered' where order_number = $1`, [num]);
    expect((await state('priya')).state).toBe('can_write');
    expect(await err(submit('ravi', 5, 'I never bought this but love it.'))).toBe('42501');
    expect(await err(submit('owner', 5, 'Staff should not review their own shop.'))).toBe('42501');
    expect(await err(submit('priya', 6, 'Out of range rating here.'))).toBe('22023');
    expect(await err(submit('priya', 5, 'short'))).toBe('22023');
    expect(await err(submit('priya', 5, 'Nice <script>alert(1)</script> piece'))).toBe('22023');
    expect(await err(submit('priya', 5, 'Beautiful finish and quick delivery.', 'Lovely'))).toBe('ok');
    expect((await state('priya')).state).toBe('pending');
  });

  it('nothing is public until approved, and the public never sees who wrote it', async () => {
    const pub = () => as(null, async (db) => (await db.query(`select id, rating, author_name, body from public.product_reviews where product_id = $1`, [productId])).rows);
    expect(await pub()).toEqual([]);
    expect(await err(as(null, (db) => db.query(`select user_id from public.product_reviews`)))).toBe('42501');
    expect(await err(as(null, (db) => db.query(`select order_id from public.product_reviews`)))).toBe('42501');
    const id = (await admin.query(`select id from public.product_reviews`)).rows[0].id;
    expect(await err(as('stock', (db) => db.query(`select public.moderate_review($1, 'published')`, [id])))).toBe('42501');
    expect(await err(as('priya', (db) => db.query(`select public.moderate_review($1, 'published')`, [id])))).toBe('42501');
    expect(await err(as('priya', (db) => db.query(`update public.product_reviews set status = 'published'`)))).toBe('42501');
    expect(await err(as('pm', (db) => db.query(`select public.moderate_review($1, 'published')`, [id])))).toBe('ok');
    const rows = await pub();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ rating: 5, author_name: 'Priya S.' });
    expect(JSON.stringify(rows)).not.toContain('test.local');
  });

  it('editing sends it back for approval; rejection keeps it private and tells the customer why', async () => {
    expect(await err(submit('priya', 4, 'Still lovely, clasp is a little stiff.'))).toBe('ok');
    expect((await state('priya')).state).toBe('pending');
    expect(await as(null, async (db) => (await db.query(`select count(*)::int c from public.product_reviews`)).rows[0].c)).toBe(0);
    const id = (await admin.query(`select id from public.product_reviews`)).rows[0].id;
    await as('owner', (db) => db.query(`select public.moderate_review($1, 'rejected', 'Please remove the phone number')`, [id]));
    const s = await state('priya');
    expect(s).toMatchObject({ state: 'rejected', review: { reject_reason: 'Please remove the phone number' } });
    const list = await as('pm', async (db) => (await db.query(`select public.admin_reviews('rejected') as l`)).rows[0].l);
    expect(list).toHaveLength(1);
    expect(JSON.stringify(list)).not.toContain('test.local');
    expect(await as('priya', async (db) => (await db.query(`select public.admin_reviews('rejected') as l`)).rows[0].l)).toBeNull();
  });
});
