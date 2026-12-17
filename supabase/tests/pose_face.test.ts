/** Model photo face box: plain numbers 0–1 only (the website frames photos with them). */
import { execFileSync } from 'node:child_process';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const DB = 'aurum_pose_face_test';
const conn = { host: process.env.PGHOST ?? '/tmp/pg', port: Number(process.env.PGPORT ?? 54329), user: 'postgres', database: DB };
let admin: pg.Client;
let poseId = '';

beforeAll(async () => {
  execFileSync('scripts/db-reset.sh', [DB], { env: { ...process.env, PGHOST: conn.host, PGPORT: String(conn.port) }, stdio: 'pipe' });
  admin = new pg.Client(conn);
  await admin.connect();
  const m = (await admin.query(`insert into public.virtual_models (name) values ('Test model') returning id`)).rows[0].id;
  poseId = (await admin.query(`insert into public.model_poses (model_id, slug, label, kind, width, height) values ($1, 'front', 'Front', 'clean', 1000, 1250) returning id`, [m])).rows[0].id;
}, 90_000);
afterAll(async () => { await admin?.end(); });

const set = async (face: unknown) => {
  try { await admin.query(`update public.model_poses set face = $1 where id = $2`, [face === null ? null : JSON.stringify(face), poseId]); return 'ok'; }
  catch (e) { return (e as { code?: string }).code ?? 'error'; }
};

describe('model photo face box', () => {
  it('accepts a box of numbers between 0 and 1, with or without the height', async () => {
    expect(await set({ x: 0.52, y: 0.27, w: 0.31 })).toBe('ok');
    expect(await set({ x: 0.5, y: 0.3, w: 0.2, h: 0.25 })).toBe('ok');
    expect(await set(null)).toBe('ok');
  });
  it('refuses anything else', async () => {
    expect(await set({ x: 2, y: 0.3, w: 0.2 })).toBe('23514');
    expect(await set({ x: '0.5', y: 0.3, w: 0.2 })).toBe('23514');
    expect(await set({ x: 0.5, y: 0.3, w: 0.2, note: '<script>' })).toBe('23514');
    expect(await set([0.5, 0.3, 0.2])).toBe('23514');
  });
});
