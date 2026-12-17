/**
 * Phase 4.2: quote_cart must give exactly the same answers as src/domain/checkout.ts,
 * and checkout settings belong to the owner.
 */
import { execFileSync } from 'node:child_process';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { quoteCart } from '../../src/domain/checkout';
import type { CheckoutSettings } from '../../src/domain/checkout';
import { CASES, caseCoupon, FIXTURE } from '../../src/domain/checkout.cases';
import type { Key } from '../../src/domain/checkout.cases';

const DB = 'aurum_checkout_test';
const conn = { host: process.env.PGHOST ?? '/tmp/pg', port: Number(process.env.PGPORT ?? 54329), user: 'postgres', database: DB };
let admin: pg.Client;
const ids = {} as Record<Key, string>;
let catSlug = '';
const users: Record<string, string> = {};

async function as<T>(who: string | null, fn: (c: pg.Client) => Promise<T>): Promise<T> {
  const c = new pg.Client(conn);
  await c.connect();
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
async function code(c: pg.Client, sql: string, params: unknown[] = []) {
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
async function setSettings(s: CheckoutSettings) {
  await admin.query(
    `update public.checkout_settings set checkout_enabled = $1, shipping_fee_minor = $2, free_shipping_above_minor = $3, ship_states = $4,
       gst_registered = $5, prices_include_tax = $6, min_order_minor = $7, cod_enabled = $8 where id = 1`,
    [s.checkout_enabled, s.shipping_fee_minor, s.free_shipping_above_minor, s.ship_states, s.gst_registered, s.prices_include_tax, s.min_order_minor, s.cod_enabled],
  );
}

beforeAll(async () => {
  execFileSync('scripts/db-reset.sh', [DB], { env: { ...process.env, PGHOST: conn.host, PGPORT: String(conn.port) }, stdio: 'pipe' });
  admin = new pg.Client(conn);
  await admin.connect();
  const catRow = (await admin.query(`select id, slug from public.product_categories where is_active and deleted_at is null order by display_order limit 1`)).rows[0];
  const cat = catRow.id;
  catSlug = catRow.slug;
  for (const [key, f] of Object.entries(FIXTURE) as [Key, (typeof FIXTURE)[Key]][]) {
    const { rows } = await admin.query(
      `insert into public.products (sku, slug, name, category_id, price_minor, tax_rate_bp, made_to_order, status)
       values ($1, $2, $3, $4, $5, $6, $7, 'draft') returning id`,
      [f.sku, `test-${key}`, f.name, cat, f.effective_price_minor, f.tax_rate_bp, f.made_to_order],
    );
    ids[key] = rows[0].id;
    await admin.query(`insert into public.product_images (product_id, url, kind) values ($1, 'images/products/test.webp', 'main')`, [ids[key]]);
    await admin.query(`update public.products set status = 'active' where id = $1`, [ids[key]]);
    await admin.query(`update public.inventory set on_hand = $2 where product_id = $1 and variant_id is null`, [ids[key], f.available]);
  }
  for (const who of ['owner', 'pm', 'shopper']) {
    const { rows } = await admin.query(`insert into auth.users (email) values ($1) returning id`, [`${who}@test.local`]);
    users[who] = rows[0].id;
  }
  await admin.query(`insert into public.user_roles (user_id, role) values ($1, 'owner'), ($2, 'product_manager')`, [users.owner, users.pm]);
}, 90_000);
afterAll(async () => {
  await admin?.end();
});

describe('quote_cart matches the TypeScript rules', () => {
  const find = (id: string) => {
    const key = (Object.keys(ids) as Key[]).find((k) => ids[k] === id);
    return key ? { id, ...FIXTURE[key], category: catSlug } : undefined;
  };
  for (const c of CASES) {
    it(c.name, async () => {
      await setSettings(c.settings);
      if (c.coupon?.create) {
        const k = c.coupon.create;
        await admin.query(`insert into public.coupons (code, kind, value, min_order_minor, max_discount_minor, starts_at, ends_at, usage_limit, category_slugs, is_active)
          values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) on conflict (code) do nothing`,
          [c.coupon.code, k.kind, k.value, k.min_order_minor, k.max_discount_minor, k.starts_at, k.ends_at, k.usage_limit,
            k.category === 'fixture' ? [catSlug] : k.category === 'other' ? ['no-such-category'] : [], k.is_active ?? true]);
      }
      const items = c.items.map(({ key, ...rest }) => ({ product_id: key === 'missing' ? 'missing' : ids[key], ...rest }));
      const expected = quoteCart(items, find, c.settings, c.state, caseCoupon(c.coupon, catSlug));
      const got = await as(null, async (db) => (await db.query(`select public.quote_cart($1::jsonb, $2, $3) as q`, [JSON.stringify(items), c.state ?? null, c.coupon?.code ?? null])).rows[0].q);
      expect(got).toEqual(expected);
    });
  }
  it('visitors cannot list coupon codes', async () => {
    await as(null, async (db) => expect(await code(db, `select code from public.coupons`)).toBe('42501'));
    await as('shopper', async (db) => expect((await db.query(`select count(*)::int as n from public.coupons`)).rows[0].n).toBe(0));
  });

  it('prices only published products', async () => {
    await setSettings({ ...CASES[2].settings });
    await admin.query(`update public.products set status = 'draft' where id = $1`, [ids.ring]);
    const q = await as(null, async (db) => (await db.query(`select public.quote_cart($1::jsonb) as q`, [JSON.stringify([{ product_id: ids.ring, quantity: 1 }])])).rows[0].q);
    expect(q.lines[0].problem).toBe('unavailable');
    expect(q.lines[0].unit_price_minor).toBe(0);
    await admin.query(`update public.products set status = 'active' where id = $1`, [ids.ring]);
  });
});

describe('checkout settings', () => {
  it('visitors see the public part only', async () => {
    await as(null, async (db) => {
      expect(await code(db, `select * from public.checkout_settings`)).toBe('42501');
      expect((await db.query(`select checkout_enabled from public.public_checkout_settings`)).rows).toHaveLength(1);
    });
  });
  it('only the owner can change them', async () => {
    await as('shopper', async (db) => {
      await db.query(`update public.checkout_settings set checkout_enabled = false`);
      expect((await db.query(`select count(*)::int as n from public.checkout_settings`)).rows[0].n).toBe(0);
    });
    await as('pm', async (db) => {
      const r = await db.query(`update public.checkout_settings set shipping_fee_minor = 1 where id = 1`);
      expect(r.rowCount).toBe(0);
    });
    await as('owner', async (db) => {
      const r = await db.query(`update public.checkout_settings set shipping_fee_minor = 9900 where id = 1`);
      expect(r.rowCount).toBe(1);
      expect(await code(db, `insert into public.checkout_settings (id) values (2)`)).not.toBe('ok');
    });
  });
  it('ordering cannot open without a delivery charge', async () => {
    await as('owner', async (db) => {
      await db.query(`update public.checkout_settings set shipping_fee_minor = null, checkout_enabled = false, cod_enabled = true where id = 1`);
      expect(await code(db, `update public.checkout_settings set checkout_enabled = true where id = 1`)).toBe('23514');
    });
  });
  it('ordering cannot open without a way to pay, and UPI needs a UPI ID', async () => {
    await as('owner', async (db) => {
      await db.query(`update public.checkout_settings set shipping_fee_minor = 0, cod_enabled = false, upi_enabled = false, checkout_enabled = false where id = 1`);
      expect(await code(db, `update public.checkout_settings set checkout_enabled = true where id = 1`)).toBe('23514');
      expect(await code(db, `update public.checkout_settings set upi_enabled = true where id = 1`)).toBe('23514');
      expect(await code(db, `update public.checkout_settings set upi_id = 'not valid' where id = 1`)).toBe('23514');
      expect(await code(db, `update public.checkout_settings set upi_enabled = true, upi_id = 'shop@okhdfcbank', checkout_enabled = true where id = 1`)).toBe('ok');
    });
  });
});
