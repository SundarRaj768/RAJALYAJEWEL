/**
 * Database policy tests: run the real migrations on a local PostgreSQL and act as
 * anonymous visitors and as each staff role, the way Supabase's API would.
 * Run: npm run test:db  (needs PGHOST/PGPORT pointing at a local server; see docs/PHASE3_SETUP.md)
 */
import { execFileSync } from 'node:child_process';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const DB = 'aurum_policy_test';
const conn = { host: process.env.PGHOST ?? '/tmp/pg', port: Number(process.env.PGPORT ?? 54329), user: 'postgres', database: DB };
let admin: pg.Client;
const users: Record<string, string> = {};

async function client() {
  const c = new pg.Client(conn);
  await c.connect();
  return c;
}

/** Runs fn inside a transaction as the given user (or anon), then rolls back. */
async function as<T>(who: string | null, fn: (c: pg.Client) => Promise<T>, commit = false): Promise<T> {
  const c = await client();
  try {
    await c.query('begin');
    await c.query(`set local role ${who ? 'authenticated' : 'anon'}`);
    await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(who ? { sub: users[who], role: 'authenticated' } : { role: 'anon' })]);
    const out = await fn(c);
    await c.query(commit ? 'commit' : 'rollback');
    return out;
  } catch (e) {
    await c.query('rollback').catch(() => {});
    throw e;
  } finally {
    await c.end();
  }
}

/** Runs one statement inside a savepoint and returns 'ok' or the SQLSTATE, keeping the transaction usable. */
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

const firstProduct = async (c: pg.Client) => (await c.query(`select id, price_minor from public.products where legacy_id = 'nk-kamala-pendant'`)).rows[0];

beforeAll(async () => {
  execFileSync('scripts/db-reset.sh', [DB], { env: { ...process.env, PGHOST: conn.host, PGPORT: String(conn.port) }, stdio: 'pipe' });
  admin = await client();
  for (const role of ['owner', 'product_manager', 'inventory_manager', 'viewer']) {
    const { rows } = await admin.query(`insert into auth.users (email) values ($1) returning id`, [`${role}@test.local`]);
    users[role] = rows[0].id;
    await admin.query(`insert into public.user_roles (user_id, role) values ($1, $2)`, [rows[0].id, role]);
  }
  const { rows } = await admin.query(`insert into auth.users (email) values ('nobody@test.local') returning id`);
  users.norole = rows[0].id;
}, 60_000);

afterAll(async () => {
  await admin?.end();
});

describe('anonymous visitors', () => {
  it('read only the public catalogue views', async () => {
    await as(null, async (c) => {
      const { rows } = await c.query('select * from public.public_products');
      expect(rows.length).toBe(26);
      expect(Object.keys(rows[0])).not.toContain('purchase_cost_minor');
      expect(await tryq(c, 'select 1 from public.products limit 1')).toBe('42501');
    });
    for (const t of ['products', 'product_costs', 'inventory', 'audit_logs', 'user_roles', 'profiles']) {
      expect(await as(null, (c) => tryq(c, `select 1 from public.${t} limit 1`))).toBe('42501');
    }
  });
  it('never see draft, inactive, archived or deleted products', async () => {
    await admin.query(`update public.products set status = 'draft' where legacy_id = 'nk-malli-ruby'`);
    await admin.query(`update public.products set deleted_at = now() where legacy_id = 'er-tara-drops'`);
    const ids = await as(null, async (c) => (await c.query('select legacy_id from public.public_products')).rows.map((r) => r.legacy_id));
    expect(ids).not.toContain('nk-malli-ruby');
    expect(ids).not.toContain('er-tara-drops');
    await admin.query(`update public.products set status = 'active' where legacy_id = 'nk-malli-ruby'`);
    await admin.query(`update public.products set deleted_at = null where legacy_id = 'er-tara-drops'`);
  });
  it('cannot write through the public views (checkout settings, website text, categories)', async () => {
    await as(null, async (c) => {
      expect(await tryq(c, `update public.public_checkout_settings set checkout_enabled = false, shipping_fee_minor = 0`)).toBe('42501');
      expect(await tryq(c, `delete from public.public_content`)).toBe('42501');
      expect(await tryq(c, `update public.public_categories set name = 'x'`)).toBe('42501');
    });
    // and no view in the public schema can be written to by the API roles (a new view cannot bring this back)
    const { rows } = await admin.query(`select v.table_name, g.grantee, g.privilege_type from information_schema.views v
      join information_schema.role_table_grants g on g.table_schema = 'public' and g.table_name = v.table_name
      where v.table_schema = 'public' and g.grantee in ('anon', 'authenticated', 'PUBLIC') and g.privilege_type in ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE')`);
    expect(rows).toEqual([]);
  });
  it('cannot change stock', async () => {
    const p = await firstProduct(admin);
    expect(await as(null, (c) => tryq(c, `select public.adjust_stock($1, 'received', 5)`, [p.id]))).toBe('42501');
  });
});

describe('roles', () => {
  it('a signed-in user without a role sees nothing', async () => {
    await as('norole', async (c) => {
      expect((await c.query('select * from public.products')).rows.length).toBe(0);
      expect(await tryq(c, `insert into public.product_categories (name, slug) values ('X', 'x')`)).toBe('42501');
    });
  });

  it('viewer reads but cannot write, see costs or move stock', async () => {
    await as('viewer', async (c) => {
      expect((await c.query('select * from public.products')).rows.length).toBe(26);
      const p = await firstProduct(c);
      const upd = await c.query(`update public.products set price_minor = 1 where id = $1`, [p.id]);
      expect(upd.rowCount).toBe(0); // RLS hides the row from updates
      expect((await c.query('select * from public.product_costs')).rows.length).toBe(0);
      expect(await tryq(c, `select public.adjust_stock($1, 'received', 1)`, [p.id])).toBe('42501');
      expect((await c.query('select * from public.audit_logs')).rows.length).toBe(0);
    });
  });

  it('product manager edits the catalogue and pricing; changes are audited', async () => {
    await as('product_manager', async (c) => {
      const cat = (await c.query(`select id from public.product_categories where slug = 'rings'`)).rows[0].id;
      const ins = await c.query(
        `insert into public.products (sku, slug, name, category_id, price_minor, mrp_minor) values ('AI-RG-9001', 'test-ring', 'Test Ring', $1, 1500000, 1800000) returning id, status, discount_percent`,
        [cat],
      );
      expect(ins.rows[0].status).toBe('draft');
      expect(Number(ins.rows[0].discount_percent)).toBeCloseTo(16.67, 2);
      const id = ins.rows[0].id;
      await c.query(`insert into public.product_costs (product_id, purchase_cost_minor) values ($1, 900000)`, [id]);
      await c.query(`update public.products set price_minor = 1400000 where id = $1`, [id]);
      await c.query(`update public.products set status = 'active' where id = $1`, [id]);
      expect((await c.query(`select published_at from public.products where id = $1`, [id])).rows[0].published_at).not.toBeNull();
      expect(await tryq(c, `select public.adjust_stock($1, 'received', 1)`, [id])).toBe('42501');
      expect((await c.query('select * from public.audit_logs')).rows.length).toBe(0); // only the owner reads the log
    });
  });

  it('records named audit actions with the actor', async () => {
    const id = await as('product_manager', async (c) => {
      const cat = (await c.query(`select id from public.product_categories where slug = 'rings'`)).rows[0].id;
      const r = await c.query(`insert into public.products (sku, slug, name, category_id, price_minor) values ('AI-RG-9002', 'audit-ring', 'Audit Ring', $1, 100000) returning id`, [cat]);
      await c.query(`insert into public.product_images (product_id, url, kind) values ($1, 'images/products/x.webp', 'main')`, [r.rows[0].id]);
      await c.query(`update public.products set price_minor = 90000 where id = $1`, [r.rows[0].id]);
      await c.query(`update public.products set status = 'active' where id = $1`, [r.rows[0].id]);
      await c.query(`update public.products set status = 'archived' where id = $1`, [r.rows[0].id]);
      return r.rows[0].id;
    }, true);
    const owner = await as('owner', async (c) => (await c.query(`select action, actor_id, actor_email from public.audit_logs where entity_id = $1 order by created_at, action`, [id])).rows);
    expect(owner.map((r) => r.action)).toEqual(['product.create', 'product.price_change', 'product.publish', 'product.archive']);
    expect(owner.every((r) => r.actor_id === users.product_manager && r.actor_email === 'product_manager@test.local')).toBe(true);
  });

  it('inventory manager moves stock through adjust_stock only', async () => {
    await as('inventory_manager', async (c) => {
      const p = await firstProduct(c);
      const before = (await c.query(`select on_hand from public.inventory where product_id = $1`, [p.id])).rows[0].on_hand;
      const r = await c.query(`select * from public.adjust_stock($1, 'received', 5, 'Supplier delivery')`, [p.id]);
      expect(r.rows[0].on_hand).toBe(before + 5);
      const d = await c.query(`select * from public.adjust_stock($1, 'damaged', 2, 'Clasp broken')`, [p.id]);
      expect(d.rows[0].on_hand).toBe(before + 3);
      expect(d.rows[0].damaged).toBe(2);
      const res = await c.query(`select * from public.adjust_stock($1, 'reserved', 1)`, [p.id]);
      expect(res.rows[0].available).toBe(before + 2);
      expect(await tryq(c, `select public.adjust_stock($1, 'adjustment', -9999, 'Count correction')`, [p.id])).toBe('23514');
      expect(await tryq(c, `select public.adjust_stock($1, 'adjustment', -1, '')`, [p.id])).toBe('22023');
      expect(await tryq(c, `select public.adjust_stock($1, 'received', -1)`, [p.id])).toBe('22023');
      expect(await tryq(c, `update public.inventory set on_hand = 999 where product_id = $1`, [p.id])).toBe('42501');
      const tx = await c.query(`select txn_type, quantity from public.inventory_transactions where product_id = $1 and reason <> 'Opening stock (demo)' order by created_at`, [p.id]);
      expect(tx.rows.map((t) => [t.txn_type, t.quantity])).toEqual([['received', 5], ['damaged', -2], ['reserved', 1]]);
      const upd = await c.query(`update public.products set name = 'x' where id = $1`, [p.id]);
      expect(upd.rowCount).toBe(0);
    });
  });

  it('two people taking the last pieces at once cannot push stock below zero', async () => {
    const p = await firstProduct(admin);
    await admin.query(`update public.inventory set on_hand = 3, reserved = 0 where product_id = $1`, [p.id]);
    const take = () => as('inventory_manager', (c) => tryq(c, `select public.adjust_stock($1, 'adjustment', -2, 'Concurrent test')`, [p.id]), true);
    const results = await Promise.all([take(), take()]);
    expect(results.sort()).toEqual(['23514', 'ok']);
    expect((await admin.query(`select on_hand from public.inventory where product_id = $1`, [p.id])).rows[0].on_hand).toBe(1);
  });

  it('owner reads the audit log but nobody can edit or delete it', async () => {
    await as('owner', async (c) => {
      expect((await c.query('select count(*)::int as n from public.audit_logs')).rows[0].n).toBeGreaterThan(0);
      expect(await tryq(c, `delete from public.audit_logs`)).toBe('42501');
      expect(await tryq(c, `update public.audit_logs set action = 'x'`)).toBe('42501');
      expect(await tryq(c, `insert into public.audit_logs (action, entity) values ('fake', 'x')`)).toBe('42501');
    });
  });

  it('owner manages roles but cannot remove the last owner; others cannot grant roles', async () => {
    await as('owner', async (c) => {
      await c.query(`update public.user_roles set role = 'product_manager' where user_id = $1`, [users.viewer]);
      expect(await tryq(c, `update public.user_roles set role = 'viewer' where user_id = $1`, [users.owner])).toBe('23514');
    });
    await as('product_manager', async (c) => {
      expect(await tryq(c, `insert into public.user_roles (user_id, role) values ($1, 'owner')`, [users.norole])).toBe('42501');
      const u = await c.query(`update public.user_roles set role = 'owner' where user_id = $1`, [users.product_manager]);
      expect(u.rowCount).toBe(0);
    });
    await as('viewer', async (c) => {
      expect(await tryq(c, `update public.profiles set is_active = false where id = $1`, [users.viewer])).toBe('42501');
    });
  });
});

describe('admin functions', () => {
  it('save_product creates a product with images, collections and cost in one go', async () => {
    await as('product_manager', async (c) => {
      const cat = (await c.query(`select id from public.product_categories where slug = 'necklaces'`)).rows[0].id;
      const col = (await c.query(`select id from public.collections where slug = 'temple'`)).rows[0].id;
      const payload = { sku: 'AI-NK-9100', slug: 'test-haram', name: 'Test Haram', category_id: cat, price_minor: 25000000, mrp_minor: 27500000,
        status: 'active', images: [{ url: 'images/products/test.webp', kind: 'main', alt: 'Test' }], collection_ids: [col], purchase_cost_minor: 15000000 };
      const id = (await c.query(`select public.save_product(null, $1) as id`, [payload])).rows[0].id;
      await c.query('set constraints all immediate');
      const row = (await c.query(`select p.status, (select count(*) from public.product_images where product_id = p.id)::int as imgs,
        (select count(*) from public.collection_products where product_id = p.id)::int as cols,
        (select purchase_cost_minor from public.product_costs where product_id = p.id) as cost,
        (select on_hand from public.inventory where product_id = p.id) as stock from public.products p where id = $1`, [id])).rows[0];
      expect(row).toEqual({ status: 'active', imgs: 1, cols: 1, cost: '15000000', stock: 0 });
    });
  });
  it('a failing part rolls the whole save back', async () => {
    await as('product_manager', async (c) => {
      const cat = (await c.query(`select id from public.product_categories where slug = 'necklaces'`)).rows[0].id;
      const bad = { sku: 'AI-NK-9101', slug: 'half-saved', name: 'Half', category_id: cat, price_minor: 100, images: [{ url: 'bad url with spaces', kind: 'main' }] };
      expect(await tryq(c, `select public.save_product(null, $1)`, [bad])).toBe('23514');
      expect((await c.query(`select count(*)::int as n from public.products where sku = 'AI-NK-9101'`)).rows[0].n).toBe(0);
    });
  });
  it('cannot publish a product without a main photo', async () => {
    await as('product_manager', async (c) => {
      const cat = (await c.query(`select id from public.product_categories where slug = 'rings'`)).rows[0].id;
      await c.query(`insert into public.products (sku, slug, name, category_id, price_minor, status) values ('AI-RG-9200', 'no-photo', 'No photo', $1, 100, 'active')`, [cat]);
      expect(await tryq(c, 'set constraints all immediate')).toBe('23514');
    });
  });
  it('only the owner deletes, and never a category that still has products', async () => {
    const cat = (await admin.query(`select id from public.product_categories where slug = 'rings'`)).rows[0].id;
    expect(await as('product_manager', (c) => tryq(c, `update public.product_categories set deleted_at = now() where id = $1`, [cat]))).toBe('42501');
    expect(await as('owner', (c) => tryq(c, `update public.product_categories set deleted_at = now() where id = $1`, [cat]))).toBe('23503');
    const empty = (await admin.query(`select id from public.product_categories where slug = 'anklets'`)).rows[0].id;
    expect(await as('owner', (c) => tryq(c, `update public.product_categories set deleted_at = now() where id = $1`, [empty]))).toBe('ok');
  });
  it('duplicate makes a draft copy with a new SKU; bulk status and category changes respect roles', async () => {
    await as('product_manager', async (c) => {
      const p = await firstProduct(c);
      const copy = (await c.query(`select public.duplicate_product($1) as id`, [p.id])).rows[0].id;
      const row = (await c.query(`select sku, status from public.products where id = $1`, [copy])).rows[0];
      expect(row.status).toBe('draft');
      expect(row.sku).toMatch(/-COPY2$/);
      expect((await c.query(`select public.set_products_status($1, 'inactive') as n`, [[p.id, copy]])).rows[0].n).toBe(2);
    });
    const p = await firstProduct(admin);
    expect(await as('inventory_manager', (c) => tryq(c, `select public.set_products_status($1, 'archived')`, [[p.id]]))).toBe('42501');
    expect(await as('viewer', (c) => tryq(c, `select public.save_product(null, '{}'::jsonb)`))).toBe('42501');
  });
});

describe('data validation in the database', () => {
  const tryInsert = (sql: string, params: unknown[] = []) =>
    as('product_manager', async (c) => {
      const cat = (await c.query(`select id from public.product_categories where slug = 'rings'`)).rows[0].id;
      return tryq(c, sql.replace('$CAT', `'${cat}'`), params);
    });
  it('rejects bad prices, promo windows, SKUs and slugs', async () => {
    expect(await tryInsert(`insert into public.products (sku, slug, name, category_id, price_minor) values ('AI-X-1', 'neg', 'N', $CAT, -1)`)).toBe('23514');
    expect(await tryInsert(`insert into public.products (sku, slug, name, category_id, price_minor, mrp_minor) values ('AI-X-2', 'mrp', 'N', $CAT, 100, 50)`)).toBe('23514');
    expect(await tryInsert(`insert into public.products (sku, slug, name, category_id, price_minor, promo_price_minor, promo_starts_at, promo_ends_at) values ('AI-X-3', 'promo', 'N', $CAT, 100, 80, now(), now() - interval '1 day')`)).toBe('23514');
    expect(await tryInsert(`insert into public.products (sku, slug, name, category_id, price_minor) values ('bad sku', 'ok-slug', 'N', $CAT, 100)`)).toBe('23514');
    expect(await tryInsert(`insert into public.products (sku, slug, name, category_id, price_minor) values ('AI-X-4', 'Bad Slug', 'N', $CAT, 100)`)).toBe('23514');
    expect(await tryInsert(`insert into public.products (sku, slug, name, category_id, price_minor) values ('AI-NK-0201', 'dup', 'N', $CAT, 100)`)).toBe('23505');
  });
  it('rejects scripts in website content and HTML in announcements', async () => {
    expect(await as('product_manager', (c) => tryq(c, `insert into public.website_content (key, body) values ('policy.returns', '<script>alert(1)</script>')`))).toBe('23514');
    expect(await as('product_manager', (c) => tryq(c, `insert into public.announcements (message) values ('<b>Sale</b>')`))).toBe('23514');
  });
  it('a promotion only changes the public price inside its window', async () => {
    const p = await firstProduct(admin);
    await admin.query(`update public.products set promo_price_minor = 10000000, promo_starts_at = now() - interval '1 day', promo_ends_at = now() + interval '1 day' where id = $1`, [p.id]);
    const active = await as(null, async (c) => (await c.query(`select effective_price_minor from public.public_products where id = $1`, [p.id])).rows[0].effective_price_minor);
    expect(Number(active)).toBe(10000000);
    await admin.query(`update public.products set promo_starts_at = now() + interval '1 day', promo_ends_at = now() + interval '2 days' where id = $1`, [p.id]);
    const later = await as(null, async (c) => (await c.query(`select effective_price_minor from public.public_products where id = $1`, [p.id])).rows[0].effective_price_minor);
    expect(Number(later)).toBe(Number(p.price_minor));
    await admin.query(`update public.products set promo_price_minor = null, promo_starts_at = null, promo_ends_at = null where id = $1`, [p.id]);
  });
});

describe('shop banners', () => {
  it('visitors see only published banners with a photo, inside their dates, and cannot change any', async () => {
    const ins = `insert into public.banners (title, image_url, link_url, status, starts_at, ends_at, display_order) values ($1, $2, $3, $4, $5, $6, $7) returning id`;
    const day = 24 * 3600 * 1000;
    const iso = (ms: number) => new Date(Date.now() + ms).toISOString();
    const live = (await admin.query(ins, ['Live', 'https://x.supabase.co/a.webp', '#/product/nk-kamala-pendant', 'published', null, null, 1])).rows[0].id;
    await admin.query(ins, ['Draft', 'https://x.supabase.co/b.webp', null, 'draft', null, null, 2]);
    await admin.query(ins, ['No photo', null, null, 'published', null, null, 3]);
    await admin.query(ins, ['Later', 'https://x.supabase.co/c.webp', null, 'published', iso(day), null, 4]);
    await admin.query(ins, ['Over', 'https://x.supabase.co/d.webp', null, 'published', iso(-2 * day), iso(-day), 5]);
    const seen = await as(null, async (c) => (await c.query('select id, title from public.public_banners order by display_order')).rows);
    expect(seen.map((r) => r.title)).toEqual(['Live']);
    await as(null, async (c) => {
      expect(await tryq(c, 'select 1 from public.banners')).toBe('42501');
      expect(await tryq(c, `update public.public_banners set title = 'x'`)).toBe('42501');
      expect(await tryq(c, `insert into public.banners (title) values ('x')`)).toBe('42501');
    });
    // staff without catalogue rights cannot add one; a product manager can; only the owner deletes
    expect(await as('viewer', (c) => tryq(c, `insert into public.banners (title) values ('x')`))).toBe('42501');
    expect(await as('product_manager', (c) => tryq(c, `insert into public.banners (title) values ('PM banner')`))).toBe('ok');
    expect(await as('product_manager', async (c) => (await c.query('delete from public.banners where id = $1', [live])).rowCount)).toBe(0);
    expect(await as('owner', async (c) => (await c.query('delete from public.banners where id = $1', [live])).rowCount)).toBe(1);
    await admin.query('delete from public.banners');
  });
  it('a banner only links inside the shop and only shows stored or site photos', async () => {
    const bad = [
      ['javascript:alert(1)', null], ['https://evil.example/x', null], ['#/admin/users', null],
      [null, 'javascript:alert(1)'], [null, 'http://plain.example/x.jpg'], [null, 'https://x.supabase.co/a.webp" onerror="x'],
    ];
    for (const [link, img] of bad) {
      await expect(admin.query(`insert into public.banners (title, link_url, image_url) values ('x', $1, $2)`, [link, img])).rejects.toThrow(/banners_/);
    }
    await admin.query(`insert into public.banners (title, link_url, image_url) values ('ok', '#/shop/necklaces', 'images/products/a.webp')`);
    await admin.query('delete from public.banners');
  });
});

describe('deleting a product for good', () => {
  it('only the owner can, and never for a product that is part of an order', async () => {
    const c = await client();
    try {
      await c.query('begin');
      const [ordered, free] = (await c.query(`select id from public.products where deleted_at is null order by created_at limit 2`)).rows.map((r) => r.id as string);
      const o = (await c.query(`insert into public.orders (order_number, public_token, idempotency_key, contact_name, contact_email, contact_phone, shipping_address, subtotal_minor, shipping_minor, total_minor)
        values ('RJ-DEL-1', repeat('ab', 24), 'idem-del-1', 'A', 'a@b.in', '9999999999', '{}'::jsonb, 100, 0, 100) returning id`)).rows[0].id;
      await c.query(`insert into public.order_items (order_id, product_id, sku, name, unit_price_minor, quantity, line_total_minor) values ($1, $2, 'X', 'X', 100, 1, 100)`, [o, ordered]);
      const actAs = async (who: string) => {
        await c.query(`set local role authenticated`);
        await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: users[who], role: 'authenticated' })]);
      };
      // a product manager deletes nothing and cannot ask about orders
      await actAs('product_manager');
      expect((await c.query('select public.product_order_count($1) as n', [free])).rows[0].n).toBeNull();
      expect((await c.query('delete from public.products where id = $1', [free])).rowCount).toBe(0);
      // the owner: the ordered piece is refused, the other one goes with its stock rows
      await actAs('owner');
      expect((await c.query('select public.product_order_count($1) as n', [ordered])).rows[0].n).toBe(1);
      expect((await c.query('select public.product_order_count($1) as n', [free])).rows[0].n).toBe(0);
      expect(await tryq(c, 'delete from public.products where id = $1', [ordered])).toBe('P0001');
      expect((await c.query('delete from public.products where id = $1', [free])).rowCount).toBe(1);
      await c.query('reset role');
      expect((await c.query('select count(*)::int n from public.inventory where product_id = $1', [free])).rows[0].n).toBe(0);
      expect((await c.query('select product_id from public.order_items where order_id = $1', [o])).rows[0].product_id).toBe(ordered);
      // and not by anyone through a direct delete either (the guard is in the database)
      expect(await tryq(c, 'delete from public.products where id = $1', [ordered])).toBe('P0001');
    } finally {
      await c.query('rollback').catch(() => {});
      await c.end();
    }
  });
});

describe('show "Only N left" switch', () => {
  it('the shop reads it; only the owner changes it', async () => {
    const c = await client();
    try {
      await c.query('begin');
      expect((await c.query('select show_stock_count from public.public_settings')).rows[0].show_stock_count).toBe(true);
      const actAs = async (who: string) => {
        await c.query(`set local role authenticated`);
        await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: users[who], role: 'authenticated' })]);
      };
      await actAs('product_manager');
      expect((await c.query('update public.website_settings set show_stock_count = false where id = 1')).rowCount).toBe(0);
      await actAs('owner');
      expect((await c.query('update public.website_settings set show_stock_count = false where id = 1')).rowCount).toBe(1);
      await c.query(`set local role anon`);
      expect((await c.query('select show_stock_count from public.public_settings')).rows[0].show_stock_count).toBe(false);
      expect(['42501', '55000']).toContain(await tryq(c, 'update public.public_settings set show_stock_count = true'));
    } finally {
      await c.query('rollback').catch(() => {});
      await c.end();
    }
  });
});
