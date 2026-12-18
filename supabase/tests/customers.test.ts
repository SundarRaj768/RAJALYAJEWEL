/**
 * Phase 4.1 customer accounts: separation from staff, own-row access, wishlist and look sync, privacy tools.
 */
import { execFileSync } from 'node:child_process';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const DB = 'aurum_customers_test';
const conn = { host: process.env.PGHOST ?? '/tmp/pg', port: Number(process.env.PGPORT ?? 54329), user: 'postgres', database: DB };
let admin: pg.Client;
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
const addr = (uid: string) => [uid, 'Asha', '+91 98765 43210', '12 Temple Street', 'Chennai', 'Tamil Nadu', '600004'];

beforeAll(async () => {
  execFileSync('scripts/db-reset.sh', [DB], { env: { ...process.env, PGHOST: conn.host, PGPORT: String(conn.port) }, stdio: 'pipe' });
  admin = new pg.Client(conn);
  await admin.connect();
  for (const who of ['asha', 'ravi', 'owner']) {
    const { rows } = await admin.query(`insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id`, [`${who}@test.local`, { full_name: who === 'asha' ? 'Asha <b>K</b>' : who, phone: '+91 98765 43210' }]);
    users[who] = rows[0].id;
  }
  await admin.query(`insert into public.user_roles (user_id, role) values ($1, 'owner')`, [users.owner]);
}, 60_000);
afterAll(async () => {
  await admin?.end();
});

describe('accounts older than customer profiles', () => {
  it('can create only their own missing profile row, then save it', async () => {
    const { rows } = await admin.query(`insert into auth.users (email, raw_user_meta_data) values ('early@test.local', '{}') returning id`);
    users.early = rows[0].id;
    await admin.query(`delete from public.customer_profiles where user_id = $1`, [users.early]); // as before the profiles existed
    await as('early', async (c) => {
      expect((await c.query(`update public.customer_profiles set full_name = 'Early' where user_id = $1 returning user_id`, [users.early])).rowCount).toBe(0);
      await c.query(`select public.ensure_my_customer_profile()`);
      await c.query(`select public.ensure_my_customer_profile()`); // twice is harmless
      expect((await c.query(`update public.customer_profiles set full_name = 'Early', phone = '9500915410' where user_id = $1 returning user_id`, [users.early])).rowCount).toBe(1);
      const own = await c.query(`select marketing_email, marketing_whatsapp from public.customer_profiles where user_id = $1`, [users.early]);
      expect(own.rows[0]).toEqual({ marketing_email: false, marketing_whatsapp: false });
      // still no direct inserts
      expect(await tryq(c, `insert into public.customer_profiles (user_id) values ($1)`, [users.asha])).toBe('42501');
    });
    // signed out: refused
    expect(await as(null, (c) => tryq(c, `select public.ensure_my_customer_profile()`))).toBe('42501');
  });
});

describe('customer sign-up', () => {
  it('creates a customer profile, never a staff one', async () => {
    const { rows } = await admin.query(`select p.kind, c.full_name, c.phone, c.marketing_email from public.profiles p join public.customer_profiles c on c.user_id = p.id where p.id = $1`, [users.asha]);
    expect(rows[0]).toEqual({ kind: 'customer', full_name: 'Asha bK/b', phone: '+91 98765 43210', marketing_email: false });
    expect((await admin.query(`select kind from public.profiles where id = $1`, [users.owner])).rows[0].kind).toBe('staff');
  });

  it('cannot become staff or read admin data', async () => {
    await as('asha', async (c) => {
      expect(await tryq(c, `insert into public.user_roles (user_id, role) values ($1, 'owner')`, [users.asha])).toBe('42501');
      expect(await tryq(c, `update public.profiles set kind = 'staff' where id = $1`, [users.asha])).toBe('42501');
      expect((await c.query('select public.is_staff() s')).rows[0].s).toBe(false);
      expect((await c.query('select count(*)::int n from public.products')).rows[0].n).toBe(0);
      expect((await c.query('select count(*)::int n from public.audit_logs')).rows[0].n).toBe(0);
      expect((await c.query('select count(*)::int n from public.public_products')).rows[0].n).toBe(26);
    });
  });
});

describe('own data only', () => {
  it('addresses are private to their owner; one default each', async () => {
    await as('asha', async (c) => {
      await c.query(`insert into public.customer_addresses (user_id, full_name, phone, line1, city, state, pincode) values ($1,$2,$3,$4,$5,$6,$7)`, addr(users.asha));
      const id = (await c.query(`insert into public.customer_addresses (user_id, full_name, phone, line1, city, state, pincode) values ($1,$2,$3,$4,$5,$6,$7) returning id`, addr(users.asha))).rows[0].id;
      await c.query('select public.set_default_address($1)', [id]);
      expect((await c.query(`select count(*)::int n from public.customer_addresses where is_default`)).rows[0].n).toBe(1);
      expect(await tryq(c, `insert into public.customer_addresses (user_id, full_name, phone, line1, city, state, pincode) values ($1,$2,$3,$4,$5,$6,$7)`, addr(users.ravi))).toBe('42501');
      expect(await tryq(c, `insert into public.customer_addresses (user_id, full_name, phone, line1, city, state, pincode) values ($1,$2,$3,$4,$5,$6,'012345')`, addr(users.asha).slice(0, 6))).toBe('23514');
      await c.query('commit');
    });
    await as('ravi', async (c) => {
      expect((await c.query('select count(*)::int n from public.customer_addresses')).rows[0].n).toBe(0);
      expect((await c.query('select count(*)::int n from public.customer_profiles')).rows[0].n).toBe(1);
    });
    await as('owner', async (c) => {
      expect((await c.query('select count(*)::int n from public.customer_addresses')).rows[0].n).toBe(2);
    });
    expect(await as(null, (c) => tryq(c, 'select 1 from public.customer_addresses'))).toBe('42501');
  });

  it('wishlist sync replaces the list and skips unknown products', async () => {
    const ids = (await admin.query(`select id from public.products order by sku limit 3`)).rows.map((r) => r.id);
    await as('asha', async (c) => {
      const out = (await c.query('select public.sync_wishlist($1::uuid[]) ids', [[ids[0], ids[1], '00000000-0000-4000-8000-000000000000']])).rows[0].ids;
      expect(out).toHaveLength(2);
      const again = (await c.query('select public.sync_wishlist($1::uuid[]) ids', [[ids[2]]])).rows[0].ids;
      expect(again).toEqual([ids[2]]);
    });
    expect(await as(null, (c) => tryq(c, 'select public.sync_wishlist($1::uuid[])', [[ids[0]]]))).toBe('42501');
  });

  it('saved looks are upserted by the browser id', async () => {
    const id = (await admin.query(`select id from public.products limit 1`)).rows[0].id;
    await as('asha', async (c) => {
      const a = (await c.query(`select public.save_look('look-1', 'Evening', $1::jsonb) id`, [JSON.stringify([{ slot: 'necklace', product_id: id }])])).rows[0].id;
      const b = (await c.query(`select public.save_look('look-1', 'Evening gold', '[]'::jsonb) id`)).rows[0].id;
      expect(a).toBe(b);
      expect((await c.query('select name from public.saved_looks')).rows).toEqual([{ name: 'Evening gold' }]);
    });
  });

  it('privacy: data export and deletion request', async () => {
    await as('asha', async (c) => {
      const d = (await c.query('select public.my_data() d')).rows[0].d;
      expect(d.email).toBe('asha@test.local');
      expect(d.addresses.length).toBe(2);
      await c.query('select public.request_account_deletion()');
      expect((await c.query('select deletion_requested_at is not null r from public.customer_profiles')).rows[0].r).toBe(true);
      expect(await tryq(c, `update public.customer_profiles set marketing_email = true`)).toBe('ok');
    });
  });
});

describe('details are kept between visits', () => {
  it('a customer updates their own profile and address, and reads the same values in a new session', async () => {
    // visit 1: change name, mobile and a preference, and edit an address
    await as('ravi', async (c) => {
      const upd = await c.query(`update public.customer_profiles set full_name = 'Ravi S', phone = '9840012345', marketing_email = true where user_id = $1 returning user_id`, [users.ravi]);
      expect(upd.rowCount).toBe(1);
      const id = (await c.query(`insert into public.customer_addresses (user_id, full_name, phone, line1, city, state, pincode, is_default) values ($1,'Ravi S','9840012345','8 Usman Road','Chennai','Tamil Nadu','600017',true) returning id`, [users.ravi])).rows[0].id;
      const edit = await c.query(`update public.customer_addresses set line2 = 'T Nagar' where id = $1 returning id`, [id]);
      expect(edit.rowCount).toBe(1);
      await c.query('commit');
    });
    // visit 2 (a new connection, as after signing in again)
    await as('ravi', async (c) => {
      const p = (await c.query(`select full_name, phone, marketing_email from public.customer_profiles where user_id = $1`, [users.ravi])).rows[0];
      expect(p).toEqual({ full_name: 'Ravi S', phone: '9840012345', marketing_email: true });
      const a = (await c.query(`select line1, line2, city, pincode, is_default from public.customer_addresses`)).rows;
      expect(a).toEqual([{ line1: '8 Usman Road', line2: 'T Nagar', city: 'Chennai', pincode: '600017', is_default: true }]);
    });
  });

  it("another customer's profile or address cannot be changed: nothing is written (the site then says so)", async () => {
    await as('asha', async (c) => {
      expect((await c.query(`update public.customer_profiles set full_name = 'X' where user_id = $1 returning user_id`, [users.ravi])).rowCount).toBe(0);
      expect((await c.query(`update public.customer_addresses set city = 'X' where user_id = $1 returning id`, [users.ravi])).rowCount).toBe(0);
      await c.query('commit');
    });
    expect((await admin.query(`select full_name from public.customer_profiles where user_id = $1`, [users.ravi])).rows[0].full_name).toBe('Ravi S');
    expect((await admin.query(`select city from public.customer_addresses where user_id = $1`, [users.ravi])).rows[0].city).toBe('Chennai');
  });
});
