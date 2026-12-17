import { createHmac } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from '../../worker/index';

const env = { ASSETS: { fetch: async () => new Response('asset') }, TURNSTILE_SECRET: 'ts-secret', HUMAN_SECRET: 'human-secret' };
const call = (body: unknown, headers: Record<string, string> = { Origin: 'https://shop.example' }) =>
  worker.fetch(new Request('https://shop.example/api/human', { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) }), env);
afterEach(() => vi.unstubAllGlobals());

describe('site worker /api/human', () => {
  it('serves the website for everything else', async () => {
    expect(await (await worker.fetch(new Request('https://shop.example/'), env)).text()).toBe('asset');
    expect((await worker.fetch(new Request('https://shop.example/api/other'), env)).status).toBe(404);
  });
  it('returns a pass the database can verify, only after Cloudflare says the visitor is human', async () => {
    const siteverify = vi.fn(async () => new Response(JSON.stringify({ success: true, hostname: 'shop.example' })));
    vi.stubGlobal('fetch', siteverify);
    const r = await call({ token: 'tok', purpose: 'order' });
    expect(r.status).toBe(200);
    const { pass } = await r.json() as { pass: string };
    const [nonce, exp, purpose, sig] = pass.split('.');
    expect(purpose).toBe('order');
    expect(Number(exp)).toBeGreaterThan(Date.now() / 1000);
    expect(sig).toBe(createHmac('sha256', 'human-secret').update(`${nonce}.${exp}.${purpose}`).digest('hex'));
    const sent = (siteverify.mock.calls[0] as unknown as [string, { body: FormData }])[1].body;
    expect(sent.get('secret')).toBe('ts-secret');
  });
  it('refuses failed checks, other sites, other hostnames and unknown purposes', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ success: false }))));
    expect((await call({ token: 'tok', purpose: 'order' })).status).toBe(403);
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ success: true, hostname: 'evil.example' }))));
    expect((await call({ token: 'tok', purpose: 'order' })).status).toBe(403);
    expect((await call({ token: 'tok', purpose: 'order' }, { Origin: 'https://evil.example' })).status).toBe(403);
    expect((await call({ token: 'tok', purpose: 'admin' })).status).toBe(400);
  });
});
