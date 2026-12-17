/** SKUs made from the category when staff leave the field empty (NECK-001, EAR-001 …). */
import { execFileSync } from 'node:child_process';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const DB = 'aurum_sku_test';
const conn = { host: process.env.PGHOST ?? '/tmp/pg', port: Number(process.env.PGPORT ?? 54329), user: 'postgres', database: DB };
let admin: pg.Client;
const users: Record<string, string> = {};
const cat: Record<string, string> = {};

async function as<T>(who: string | null, fn: (c: pg.Client) => Promise<T>): Promise<T> {
  const c = new pg.Client(conn);
  await c.connect();
  try {
    await c.query('begin');
    await c.query(`set local role ${who ? 'authenticated' : 'anon'}`);
    await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(who ? { sub: users[who], role: 'authenticated' } : { role: 'anon' })]);
    const out = await fn(c);
    await c.query('commit');
    return out;
  } catch (e) {
    await c.query('rollback').catch(() => {});
    throw e;
  } finally {
    await c.end();
  }
}
const save = (c: pg.Client, p: Record<string, unknown>, id: string | null = null) =>
  c.query('select public.save_product($1, $2) id', [id, JSON.stringify({ price_minor: 100000, status: 'draft', ...p })]).then((r) => r.rows[0].id as string);
const skuOf = async (id: string) => (await admin.query('select sku from public.products where id = $1', [id])).rows[0].sku as string;

beforeAll(async () => {
  execFileSync('scripts/db-reset.sh', [DB], { env: { ...process.env, PGHOST: conn.host, PGPORT: String(conn.port) }, stdio: 'pipe' });
  admin = new pg.Client(conn);
  await admin.connect();
  for (const role of ['owner', 'viewer']) {
    const { rows } = await admin.query(`insert into auth.users (email) values ($1) returning id`, [`${role}@sku.local`]);
    users[role] = rows[0].id;
    await admin.query(`insert into public.user_roles (user_id, role) values ($1, $2)`, [rows[0].id, role]);
  }
  for (const r of (await admin.query('select id, slug from public.product_categories')).rows) cat[r.slug] = r.id;
  // a clean slate: only the products made here
  await admin.query('delete from public.products');
}, 90_000);
afterAll(async () => { await admin?.end(); });

describe('SKU made from the category', () => {
  it('numbers each category on its own, from 001', async () => {
    const a = await as('owner', (c) => save(c, { name: 'Neck A', slug: 'neck-a', category_id: cat.necklaces, sku: '' }));
    const b = await as('owner', (c) => save(c, { name: 'Neck B', slug: 'neck-b', category_id: cat.necklaces }));
    const e = await as('owner', (c) => save(c, { name: 'Ear A', slug: 'ear-a', category_id: cat.earrings, sku: '' }));
    expect([await skuOf(a), await skuOf(b), await skuOf(e)]).toEqual(['NECK-001', 'NECK-002', 'EAR-001']);
  });

  it('keeps an SKU typed by staff, and an edit that empties it keeps the old one', async () => {
    const id = await as('owner', (c) => save(c, { name: 'Ring own', slug: 'ring-own', category_id: cat.rings, sku: 'SHOP-RG-77' }));
    expect(await skuOf(id)).toBe('SHOP-RG-77');
    await as('owner', (c) => save(c, { name: 'Ring own', slug: 'ring-own', category_id: cat.rings, sku: '' }, id));
    expect(await skuOf(id)).toBe('SHOP-RG-77');
  });

  it('never reuses the number of a removed product', async () => {
    await admin.query(`update public.products set deleted_at = now() where sku = 'NECK-002'`);
    const c = await as('owner', (cl) => save(cl, { name: 'Neck C', slug: 'neck-c', category_id: cat.necklaces, sku: '' }));
    expect(await skuOf(c)).toBe('NECK-003');
  });

  it('shows staff the next SKU, and not the public', async () => {
    expect(await as('owner', async (c) => (await c.query('select public.next_sku($1) s', [cat.necklaces])).rows[0].s)).toBe('NECK-004');
    expect(await as('viewer', async (c) => (await c.query('select public.next_sku($1) s', [cat.bangles])).rows[0].s)).toBe('BANG-001');
    await expect(as(null, (c) => c.query('select public.next_sku($1)', [cat.bangles]))).rejects.toMatchObject({ code: '42501' });
  });
});
