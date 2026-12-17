/**
 * Phase 4.4: cash on delivery and manual UPI. Only the owner, after checking the account, can mark an order paid.
 */
import { execFileSync } from 'node:child_process';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FIXTURE } from '../../src/domain/checkout.cases';
import type { Key } from '../../src/domain/checkout.cases';

const DB = 'aurum_payments_test';
const conn = { host: process.env.PGHOST ?? '/tmp/pg', port: Number(process.env.PGPORT ?? 54329), user: 'postgres', database: DB };
let admin: pg.Client;
const ids = {} as Record<Key, string>;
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
const address = { full_name: 'Asha K', phone: '9876543210', line1: '12 Temple Street', city: 'Madurai', state: 'Tamil Nadu', pincode: '625001' };
async function place(method: string, qty = 1) {
  const email = `p${++n}@example.com`;
  const r = await as(null, async (db) => (await db.query(`select public.place_order($1, $2, $3, $4, $5, $6) as r`, [
    JSON.stringify([{ product_id: ids.necklace, quantity: qty }]), JSON.stringify({ full_name: 'Asha K', email, phone: '9876543210' }),
    JSON.stringify(address), FIXTURE.necklace.effective_price_minor * qty + 15000, `pay-key-${n}-${Date.now()}`, method,
  ])).rows[0].r);
  const id = r.ok ? (await admin.query(`select id from public.orders where order_number = $1`, [r.order_number])).rows[0].id : null;
  return { ...r, id };
}
const order = async (id: string) => (await admin.query(`select status, payment_status, payment_reference, reservation_expires_at from public.orders where id = $1`, [id])).rows[0];
const reserved = async () => (await admin.query(`select reserved from public.inventory where product_id = $1 and variant_id is null`, [ids.necklace])).rows[0].reserved as number;

beforeAll(async () => {
  execFileSync('scripts/db-reset.sh', [DB], { env: { ...process.env, PGHOST: conn.host, PGPORT: String(conn.port) }, stdio: 'pipe' });
  admin = new pg.Client(conn);
  await admin.connect();
  const cat = (await admin.query(`select id from public.product_categories where is_active and deleted_at is null order by display_order limit 1`)).rows[0].id;
  for (const [k, f] of Object.entries(FIXTURE) as [Key, (typeof FIXTURE)[Key]][]) {
    const { rows } = await admin.query(`insert into public.products (sku, slug, name, category_id, price_minor, tax_rate_bp, made_to_order, status) values ($1, $2, $3, $4, $5, $6, $7, 'draft') returning id`,
      [f.sku, `test-${k}`, f.name, cat, f.effective_price_minor, f.tax_rate_bp, f.made_to_order]);
    ids[k] = rows[0].id;
    await admin.query(`insert into public.product_images (product_id, url, kind) values ($1, 'images/products/test.webp', 'main')`, [ids[k]]);
    await admin.query(`update public.products set status = 'active' where id = $1`, [ids[k]]);
  }
  await admin.query(`update public.inventory set on_hand = 50 where product_id = $1`, [ids.necklace]);
  await admin.query(`update public.checkout_settings set cod_enabled = true, upi_enabled = true, upi_id = 'shop@okhdfcbank', upi_payee_name = 'Test Jewels',
    checkout_enabled = true, shipping_fee_minor = 15000 where id = 1`);
  for (const who of ['owner', 'stock', 'shopper']) {
    const { rows } = await admin.query(`insert into auth.users (email) values ($1) returning id`, [`${who}@test.local`]);
    users[who] = rows[0].id;
  }
  await admin.query(`insert into public.user_roles (user_id, role) values ($1, 'owner'), ($2, 'inventory_manager')`, [users.owner, users.stock]);
}, 90_000);
afterAll(async () => {
  await admin?.end();
});

describe('cash on delivery', () => {
  it('is confirmed at once, holds the pieces without a time limit, and is not paid', async () => {
    const before = await reserved();
    const r = await place('cod');
    expect(r.ok).toBe(true);
    expect(await order(r.id)).toMatchObject({ status: 'confirmed', payment_status: 'unpaid', reservation_expires_at: null });
    expect(await reserved()).toBe(before + 1);
  });
  it('is paid only when the owner records the cash after delivery', async () => {
    const r = await place('cod');
    await as('owner', async (db) => {
      expect(await code(db, `select public.confirm_payment($1, '', true, '')`, [r.id])).toBe('22023');
      await db.query(`select public.set_order_status($1, 'packed', '')`, [r.id]);
      const courier = (await db.query(`select id from public.couriers where name = 'India Post'`)).rows[0].id;
      await db.query(`select public.save_shipment($1, $2, 'EE123456789IN', null, '')`, [r.id, courier]);
      await db.query(`select public.set_order_status($1, 'delivered', '')`, [r.id]);
    });
    await as('stock', async (db) => expect(await code(db, `select public.confirm_payment($1, '', true, '')`, [r.id])).toBe('42501'));
    await as('owner', async (db) => {
      expect(await code(db, `select public.confirm_payment($1, '', false, '')`, [r.id])).toBe('22023');
      expect(await code(db, `select public.confirm_payment($1, '', true, 'Cash with the courier')`, [r.id])).toBe('ok');
    });
    expect(await order(r.id)).toMatchObject({ status: 'delivered', payment_status: 'paid' });
  });
  it('respects the owner’s limits', async () => {
    await admin.query(`update public.checkout_settings set cod_max_order_minor = 100000 where id = 1`);
    expect(await place('cod')).toMatchObject({ ok: false, reason: 'payment' });
    await admin.query(`update public.checkout_settings set cod_max_order_minor = null, cod_enabled = false where id = 1`);
    expect(await place('cod')).toMatchObject({ ok: false, reason: 'payment' });
    expect(await place('card')).toMatchObject({ ok: false, reason: 'payment' });
    await admin.query(`update public.checkout_settings set cod_enabled = true where id = 1`);
  });
});

describe('manual UPI', () => {
  it('shows where to pay only while payment is due', async () => {
    const r = await place('upi_manual');
    const o = await as(null, async (db) => (await db.query(`select public.get_order($1) as o`, [r.token])).rows[0].o);
    expect(o).toMatchObject({ status: 'pending_payment', payment_method: 'upi_manual', pay_to: { upi_id: 'shop@okhdfcbank', payee_name: 'Test Jewels' } });
    expect(o).not.toHaveProperty('payment_proof_path');
  });

  it('a shopper can add a screenshot to their own order only, and nobody but staff can read it', async () => {
    const r = await place('upi_manual');
    const other = await place('upi_manual');
    await as(null, async (db) => {
      expect(await code(db, `insert into storage.objects (bucket_id, name) values ('payment-proofs', $1)`, [`${r.token}/proof.webp`])).toBe('ok');
      expect(await code(db, `insert into storage.objects (bucket_id, name) values ('payment-proofs', $1)`, [`${'0'.repeat(48)}/proof.webp`])).toBe('42501');
      expect(await code(db, `insert into storage.objects (bucket_id, name) values ('payment-proofs', 'proof.webp')`)).toBe('42501');
      expect((await db.query(`select count(*)::int as n from storage.objects where bucket_id = 'payment-proofs'`)).rows[0].n).toBe(0);
    });
    await as('shopper', async (db) => expect((await db.query(`select count(*)::int as n from storage.objects where bucket_id = 'payment-proofs'`)).rows[0].n).toBe(0));
    await as('stock', async (db) => expect((await db.query(`select count(*)::int as n from storage.objects where bucket_id = 'payment-proofs'`)).rows[0].n).toBe(1));
    // someone else's screenshot path cannot be attached
    await as(null, async (db) => expect(await code(db, `select public.submit_payment_proof($1, 'UTR123456789', $2)`, [other.token, `${r.token}/proof.webp`])).toBe('22023'));
  });

  it('sending payment details waits for the owner; it is not payment', async () => {
    const r = await place('upi_manual');
    await as(null, async (db) => {
      expect(await code(db, `select public.submit_payment_proof($1, 'x', null)`, [r.token])).toBe('22023');
      await db.query(`insert into storage.objects (bucket_id, name) values ('payment-proofs', $1)`, [`${r.token}/shot.webp`]);
      expect(await code(db, `select public.submit_payment_proof($1, '412345678901', $2)`, [r.token, `${r.token}/shot.webp`])).toBe('ok');
      expect(await code(db, `select public.submit_payment_proof($1, '412345678901', null)`, [r.token])).toBe('22023');
    });
    expect(await order(r.id)).toMatchObject({ status: 'pending_payment', payment_status: 'pending_verification', payment_reference: '412345678901' });
    // a payment being checked does not expire
    await admin.query(`update public.orders set reservation_expires_at = now() - interval '1 minute' where id = $1`, [r.id]);
    await as('owner', async (db) => db.query(`select public.expire_unpaid_orders()`));
    expect((await order(r.id)).status).toBe('pending_payment');
    // only the owner, after checking the account, marks it paid
    await as('stock', async (db) => expect(await code(db, `select public.confirm_payment($1, '412345678901', true, '')`, [r.id])).toBe('42501'));
    await as('owner', async (db) => {
      expect(await code(db, `select public.confirm_payment($1, '412345678901', false, '')`, [r.id])).toBe('22023');
      expect(await code(db, `select public.confirm_payment($1, '412345678901', true, 'Seen in HDFC statement')`, [r.id])).toBe('ok');
      expect(await code(db, `select public.confirm_payment($1, '412345678901', true, '')`, [r.id])).toBe('22023');
    });
    expect(await order(r.id)).toMatchObject({ status: 'confirmed', payment_status: 'paid', reservation_expires_at: null });
    const o = await as(null, async (db) => (await db.query(`select public.get_order($1) as o`, [r.token])).rows[0].o);
    expect(o.pay_to).toBeNull();
    expect(o.events.map((e: { kind: string }) => e.kind)).toEqual(['placed', 'payment', 'payment']);
  });

  it('wrong details are sent back with a reason and a fresh hold', async () => {
    const r = await place('upi_manual');
    await as(null, async (db) => db.query(`select public.submit_payment_proof($1, 'WRONG12345', null)`, [r.token]));
    await as('owner', async (db) => {
      expect(await code(db, `select public.reject_payment($1, '')`, [r.id])).toBe('22023');
      expect(await code(db, `select public.reject_payment($1, 'No payment with this reference in our account')`, [r.id])).toBe('ok');
    });
    const o = await order(r.id);
    expect(o).toMatchObject({ status: 'pending_payment', payment_status: 'unpaid' });
    expect(new Date(o.reservation_expires_at).getTime()).toBeGreaterThan(Date.now());
    const view = await as(null, async (db) => (await db.query(`select public.get_order($1) as o`, [r.token])).rows[0].o);
    expect(view.events.at(-1).note).toContain('No payment with this reference');
  });

  it('nobody can set an order paid directly', async () => {
    for (const who of [null, 'shopper', 'stock', 'owner']) {
      await as(who, async (db) => expect(await code(db, `update public.orders set payment_status = 'paid'`)).toBe('42501'));
    }
  });
});
