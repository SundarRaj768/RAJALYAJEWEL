/**
 * Phase 5.3: try-on assets (published ones public, editing for owner and product manager only) and anonymous
 * usage counts (counters only; nothing else can be written through them).
 */
import { execFileSync } from 'node:child_process';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const DB = 'aurum_tryon_test';
const conn = { host: process.env.PGHOST ?? '/tmp/pg', port: Number(process.env.PGPORT ?? 54329), user: 'postgres', database: DB };
let admin: pg.Client;
const users: Record<string, string> = {};
let product = '';
let hidden = '';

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
const row = (pid: string, slot = 'earrings', status = 'draft') =>
  [pid, slot, 'https://example.supabase.co/storage/v1/object/public/media/jewellery/x.webp', 1.6, 0.25, -0.02, 0.01, 0, status];
const insert = `insert into public.tryon_assets (product_id, slot, image_url, aspect, scale, dx, dy, rot, status) values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`;

beforeAll(async () => {
  execFileSync('scripts/db-reset.sh', [DB], { env: { ...process.env, PGHOST: conn.host, PGPORT: String(conn.port) }, stdio: 'pipe' });
  admin = new pg.Client(conn);
  await admin.connect();
  const ids = (await admin.query(`select id from public.public_products order by id limit 2`)).rows;
  product = ids[0].id;
  hidden = (await admin.query(`select id from public.products where id <> all($1) limit 1`, [ids.map((r) => r.id)])).rows[0].id;
  await admin.query(`update public.products set status = 'draft' where id = $1`, [hidden]);
  for (const who of ['owner', 'pm', 'stock', 'viewer', 'customer']) users[who] = (await admin.query(`insert into auth.users (email) values ($1) returning id`, [`${who}@test.local`])).rows[0].id;
  await admin.query(`insert into public.user_roles (user_id, role) values ($1, 'owner'), ($2, 'product_manager'), ($3, 'inventory_manager'), ($4, 'viewer')`, [users.owner, users.pm, users.stock, users.viewer]);
}, 90_000);
afterAll(async () => { await admin?.end(); });

describe('try-on assets', () => {
  it('only the owner and product managers can add or change them', async () => {
    expect(await err(as(null, (db) => db.query(insert, row(product))))).toBe('42501');
    expect(await err(as('customer', (db) => db.query(insert, row(product))))).toBe('42501');
    expect(await err(as('stock', (db) => db.query(insert, row(product))))).toBe('42501');
    expect(await err(as('pm', (db) => db.query(insert, row(product))))).toBe('ok');
    expect(await err(as('owner', (db) => db.query(insert, row(hidden, 'necklace', 'published'))))).toBe('ok');
    expect(await err(as('viewer', (db) => db.query(`update public.tryon_assets set scale = 1`)))).toBe('ok'); // RLS: nothing changes
    expect((await admin.query(`select count(*)::int c from public.tryon_assets where scale = 1`)).rows[0].c).toBe(0);
    expect(await err(as('pm', (db) => db.query(insert, [product, 'ring', 'javascript:alert(1)', 1, 1, 0, 0, 0, 'draft'])))).toBe('23514');
    expect(await err(as('pm', (db) => db.query(insert, [product, 'ring', 'images/x.webp', 1, 99, 0, 0, 0, 'draft'])))).toBe('23514');
  });
  it('shoppers see only published assets of pieces on sale', async () => {
    const pub = () => as(null, async (db) => (await db.query(`select product_id, slot from public.tryon_assets`)).rows);
    expect(await pub()).toEqual([]); // one draft, one published for a hidden product
    await as('pm', (db) => db.query(`update public.tryon_assets set status = 'published' where product_id = $1`, [product]));
    expect(await pub()).toEqual([{ product_id: product, slot: 'earrings' }]);
    expect((await as('viewer', async (db) => (await db.query(`select count(*)::int c from public.tryon_assets`)).rows[0].c))).toBe(2);
  });
});

describe('try-on usage counts', () => {
  it('count anonymously by day; unknown values are ignored', async () => {
    await as(null, (db) => db.query(`select public.count_tryon('tried', 'camera', $1)`, [product]));
    await as(null, (db) => db.query(`select public.count_tryon('tried', 'camera', $1)`, [product]));
    await as(null, (db) => db.query(`select public.count_tryon('open', 'model', null)`));
    await as(null, (db) => db.query(`select public.count_tryon('drop table', 'camera', null)`));
    await as(null, (db) => db.query(`select public.count_tryon('open', 'spy', null)`));
    await as(null, (db) => db.query(`select public.count_tryon('open', 'photo', '00000000-0000-4000-8000-000000000001')`));
    const rows = (await admin.query(`select product_id, mode, event, count from public.tryon_usage_daily order by event, mode`)).rows;
    expect(rows).toEqual([
      { product_id: null, mode: 'model', event: 'open', count: 1 },
      { product_id: null, mode: 'photo', event: 'open', count: 1 },
      { product_id: product, mode: 'camera', event: 'tried', count: 2 },
    ]);
    expect(await err(as(null, (db) => db.query(`select * from public.tryon_usage_daily`)))).toBe('42501');
    expect(await err(as('customer', async (db) => { const r = (await db.query(`select count(*)::int c from public.tryon_usage_daily`)).rows[0].c; if (r) throw Object.assign(new Error(), { code: 'leak' }); }))).toBe('ok');
  });
  it('the overview is for staff', async () => {
    const o = await as('viewer', async (db) => (await db.query(`select public.tryon_overview(30) as o`)).rows[0].o);
    expect(o.by_product[0]).toMatchObject({ product_id: product, tried: 2 });
    expect(await as('customer', async (db) => (await db.query(`select public.tryon_overview(30) as o`)).rows[0].o)).toBeNull();
    expect(await err(as(null, (db) => db.query(`select public.tryon_overview(30)`)))).toBe('42501');
  });
});
