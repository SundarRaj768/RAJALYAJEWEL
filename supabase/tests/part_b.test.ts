/**
 * Part B database rules: media library, models, Placement Studio, content, showroom, CSV import.
 * Run: npm run test:db
 */
import { execFileSync } from 'node:child_process';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const DB = 'aurum_partb_test';
const conn = { host: process.env.PGHOST ?? '/tmp/pg', port: Number(process.env.PGPORT ?? 54329), user: 'postgres', database: DB };
const MODEL = 'a0000000-0000-4000-8000-000000000001';
const POSE = 'a0000000-0000-4000-8000-000000000002';
let admin: pg.Client;
const users: Record<string, string> = {};

async function client() {
  const c = new pg.Client(conn);
  await c.connect();
  return c;
}
async function as<T>(who: string | null, fn: (c: pg.Client) => Promise<T>): Promise<T> {
  const c = await client();
  try {
    await c.query('begin');
    await c.query(`set local role ${who ? 'authenticated' : 'anon'}`);
    await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(who ? { sub: users[who], role: 'authenticated' } : { role: 'anon' })]);
    return await fn(c);
  } finally {
    await c.query('rollback').catch(() => {});
    await c.end();
  }
}
async function tryq(c: pg.Client, sql: string, params: unknown[] = []) {
  await c.query('savepoint t');
  try {
    await c.query(sql, params);
    await c.query('release savepoint t');
    return 'ok';
  } catch (e) {
    await c.query('rollback to savepoint t');
    return (e as { code?: string }).code ?? 'error';
  }
}

beforeAll(async () => {
  execFileSync('scripts/db-reset.sh', [DB], { env: { ...process.env, PGHOST: conn.host, PGPORT: String(conn.port) }, stdio: 'pipe' });
  admin = await client();
  for (const role of ['owner', 'product_manager', 'inventory_manager', 'viewer']) {
    const { rows } = await admin.query(`insert into auth.users (email) values ($1) returning id`, [`${role}@test.local`]);
    users[role] = rows[0].id;
    await admin.query(`insert into public.user_roles (user_id, role) values ($1, $2)`, [rows[0].id, role]);
  }
}, 60_000);
afterAll(async () => {
  await admin?.end();
});

describe('studio model and placements', () => {
  it('ships the studio model unpublished until permission is confirmed', async () => {
    expect(await as(null, async (c) => (await c.query('select count(*)::int n from public.public_placements')).rows[0].n)).toBe(0);
    await as('owner', async (c) => {
      expect(await tryq(c, `update public.model_poses set status = 'published' where id = $1`, [POSE])).toBe('23514');
      await c.query(`update public.virtual_models set usage_permission_confirmed = true where id = $1`, [MODEL]);
      expect(await tryq(c, `update public.model_poses set status = 'published' where id = $1`, [POSE])).toBe('ok');
      const { rows } = await c.query('select count(*)::int n from public.public_placements');
      expect(rows[0].n).toBe(17);
    });
  });

  it('never places jewellery on a photo that already shows jewellery', async () => {
    await as('product_manager', async (c) => {
      const { rows } = await c.query(`insert into public.model_poses (model_id, slug, label, kind, width, height) values ($1, 'look-1', 'Look', 'look', 100, 100) returning id`, [MODEL]);
      const pid = (await c.query(`select id from public.products limit 1`)).rows[0].id;
      expect(await tryq(c, `insert into public.jewellery_placements (product_id, pose_id, slot, x, y, w, h, src) values ($1, $2, 'necklace', 0.1, 0.1, 0.2, 0.2, 'images/a.webp')`, [pid, rows[0].id])).toBe('23514');
    });
  });

  it('publishing a placement retires the earlier published one', async () => {
    await as('product_manager', async (c) => {
      const old = (await c.query(`select id, product_id, slot from public.jewellery_placements where status = 'published' and slot = 'necklace' limit 1`)).rows[0];
      const { rows } = await c.query(
        `insert into public.jewellery_placements (product_id, pose_id, slot, x, y, w, h, src) values ($1, $2, 'necklace', 0.3, 0.4, 0.2, 0.2, 'images/b.webp') returning id`,
        [old.product_id, POSE],
      );
      await c.query('select public.publish_placement($1)', [rows[0].id]);
      const st = (await c.query(`select id, status, version from public.jewellery_placements where id in ($1, $2)`, [old.id, rows[0].id])).rows;
      expect(st.find((r) => r.id === old.id).status).toBe('draft');
      expect(st.find((r) => r.id === rows[0].id)).toMatchObject({ status: 'published', version: 2 });
    });
    await as('inventory_manager', async (c) => {
      const id = (await c.query(`select id from public.jewellery_placements limit 1`)).rows[0].id;
      expect(await tryq(c, 'select public.publish_placement($1)', [id])).toBe('42501');
    });
  });
});

describe('media library', () => {
  it('product managers add photos, only the owner deletes, visitors see nothing', async () => {
    await as('product_manager', async (c) => {
      expect(await tryq(c, `insert into public.media_assets (url, name, kind) values ('https://x.supabase.co/storage/v1/object/public/media/a.webp', 'a', 'product')`)).toBe('ok');
      const n = (await c.query(`delete from public.media_assets`)).rowCount;
      expect(n).toBe(0); // RLS: no rows deletable for this role
    });
    await as('viewer', async (c) => {
      expect(await tryq(c, `insert into public.media_assets (url, name) values ('a.webp', 'a')`)).toBe('42501');
    });
    expect(await as(null, (c) => tryq(c, 'select 1 from public.media_assets'))).toBe('42501');
    await as('owner', async (c) => {
      expect((await c.query(`delete from public.media_assets where name = 'p9_rg.webp'`)).rowCount).toBe(1);
    });
  });
});

describe('content and showroom', () => {
  it('visitors see published content only, and HTML is refused', async () => {
    await as('owner', async (c) => {
      await c.query(`update public.website_content set body = 'Free gift wrapping this week', status = 'published' where key = 'announcement'`);
      await c.query(`update public.website_content set body = 'Draft text', status = 'draft' where key = 'story.body'`);
      expect(await tryq(c, `update public.website_content set body = '<script>alert(1)</script>' where key = 'story.title'`)).toBe('23514');
      await c.query('set local role anon');
      await c.query(`select set_config('request.jwt.claims', '{"role":"anon"}', true)`);
      const { rows } = await c.query('select key, body from public.public_content order by key');
      expect(rows).toEqual([{ key: 'announcement', body: 'Free gift wrapping this week' }]);
    });
  });

  it('only the owner publishes the showroom', async () => {
    const cfg = JSON.stringify({ category_order: ['bridal', 'necklaces'], hidden: ['anklets'], default_look: 'ivory-temple' });
    await as('product_manager', async (c) => {
      expect(await tryq(c, 'select public.publish_showroom($1::jsonb, false, 0)', [cfg])).toBe('42501');
    });
    await as('owner', async (c) => {
      await c.query('select public.publish_showroom($1::jsonb, false, 0)', [cfg]);
      const { rows } = await c.query('select config from public.public_showroom');
      expect(rows).toHaveLength(1);
      expect(rows[0].config.hidden).toEqual(['anklets']);
      expect((await c.query('select intro_enabled from public.public_settings')).rows[0].intro_enabled).toBe(false);
    });
  });
});

describe('CSV import', () => {
  const row = (sku: string, price: number, cat: string) => ({ sku, slug: sku.toLowerCase(), name: `Imported ${sku}`, category_id: cat, price_minor: price, status: 'draft' });
  it('imports every row or none', async () => {
    await as('product_manager', async (c) => {
      const cat = (await c.query(`select id from public.product_categories where slug = 'rings'`)).rows[0].id;
      const before = (await c.query('select count(*)::int n from public.products')).rows[0].n;
      expect(await tryq(c, 'select public.import_products($1::jsonb)', [JSON.stringify([row('AI-RG-0901', 100000, cat), row('bad sku', 1, cat)])])).toBe('23514');
      expect((await c.query('select count(*)::int n from public.products')).rows[0].n).toBe(before);
      const n = (await c.query('select public.import_products($1::jsonb) n', [JSON.stringify([row('AI-RG-0901', 100000, cat), { ...row('AI-NK-0201', 15000000, cat), name: 'Renamed' }])])).rows[0].n;
      expect(n).toBe(2);
      expect((await c.query(`select name from public.products where sku = 'AI-NK-0201'`)).rows[0].name).toBe('Renamed');
    });
    await as('viewer', async (c) => {
      expect(await tryq(c, 'select public.import_products($1::jsonb)', ['[]'])).toBe('42501');
    });
  });
});
