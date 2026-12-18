import { afterEach, describe, expect, it, vi } from 'vitest';
import { OUT, enhance, enhancePrompt } from '../../worker/enhance';
import type { Env } from '../../worker/index';

const ORIGIN = 'https://shop.example';
const jpeg = (bytes = 2000) => new File([new Uint8Array(bytes)], 'x.jpg', { type: 'image/jpeg' });
function request(form: FormData, auth = 'Bearer a.b.c') {
  return new Request(`${ORIGIN}/api/enhance`, { method: 'POST', headers: { Origin: ORIGIN, Authorization: auth }, body: form });
}
function env(run: (model: string, input: unknown) => Promise<unknown>): Env {
  return { ASSETS: { fetch: async () => new Response() }, AI: { run }, SUPABASE_URL: 'https://db.example', SUPABASE_PUBLISHABLE_KEY: 'k' };
}
const staff = (yes: boolean) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(yes), { status: 200 })));
const both = (kind = 'necklace') => { const f = new FormData(); f.append('scene', jpeg()); f.append('piece', jpeg()); f.append('kind', kind); return f; };

afterEach(() => vi.unstubAllGlobals());

describe('AI finish (worker)', () => {
  it('is for shop staff only', async () => {
    staff(false);
    const run = vi.fn();
    const r = await enhance(request(both()), env(run));
    expect(r.status).toBe(403);
    expect(run).not.toHaveBeenCalled();
  });

  it('refuses a missing, wrong-type or too-large picture', async () => {
    staff(true);
    const run = vi.fn();
    const noPiece = new FormData(); noPiece.append('scene', jpeg()); noPiece.append('kind', 'necklace');
    expect((await enhance(request(noPiece), env(run))).status).toBe(400);
    const big = new FormData(); big.append('scene', jpeg(700_000)); big.append('piece', jpeg()); big.append('kind', 'necklace');
    expect((await enhance(request(big), env(run))).status).toBe(400);
    expect((await enhance(request(both('crown')), env(run))).status).toBe(400);
    expect(run).not.toHaveBeenCalled();
  });

  it('sends both pictures with the prompt at the model photo shape and returns the finished photo', async () => {
    staff(true);
    let sent: FormData | null = null;
    const run = vi.fn(async (model: string, input: unknown) => {
      expect(model).toBe('@cf/black-forest-labs/flux-2-klein-4b');
      const m = (input as { multipart: { body: ReadableStream; contentType: string } }).multipart;
      sent = await new Response(m.body, { headers: { 'content-type': m.contentType } }).formData();
      return { image: '/9j/' + 'A'.repeat(2000) };
    });
    const r = await enhance(request(both('earrings')), env(run));
    expect(r.status).toBe(200);
    expect(((await r.json()) as { image: string }).image).toMatch(/^data:image\/jpeg;base64,\/9j\//);
    expect(String(sent!.get('prompt')).replace(/\r\n/g, '\n')).toBe(enhancePrompt('earrings'));
    expect(sent!.get('width')).toBe(String(OUT.width));
    expect(sent!.get('height')).toBe(String(OUT.height));
    expect(sent!.get('input_image_0')).toBeTruthy();
    expect(sent!.get('input_image_1')).toBeTruthy();
  });

  it('says plainly when the free daily allowance is used up', async () => {
    staff(true);
    const r = await enhance(request(both()), env(async () => { throw new Error('4006: you have used up your daily free allocation of 10,000 neurons'); }));
    expect(r.status).toBe(429);
    expect(((await r.json()) as { error: string }).error).toMatch(/used up/);
  });
});
