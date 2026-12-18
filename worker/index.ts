// The website's Cloudflare Worker. Pages and images are served as static assets (free, unlimited); the only code
// that runs is /api/human: it checks a Cloudflare Turnstile token (bot protection, free) and returns a short-lived
// signed pass that the database accepts once for a new order, return request or review.
// Secrets live in the Worker (TURNSTILE_SECRET, HUMAN_SECRET), never in the website or in Git.
// /api/describe (staff only) reads a product photo with Cloudflare Workers AI (free daily allowance) and
// suggests the catalogue fields; see describe.ts. /api/enhance (staff only) gives a try-on picture an AI finish; see enhance.ts.

import { describe } from './describe';
import { enhance } from './enhance';
import { json } from './http';

export interface Env {
  ASSETS: { fetch: (req: Request) => Promise<Response> };
  TURNSTILE_SECRET?: string;
  HUMAN_SECRET?: string;
  AI?: { run: (model: string, input: unknown) => Promise<unknown> };
  SUPABASE_URL?: string;
  SUPABASE_PUBLISHABLE_KEY?: string;
}
const PURPOSES = ['order', 'return', 'review'];
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');

async function human(req: Request, env: Env) {
  if (req.method !== 'POST') return json(405, { error: 'Method not allowed' });
  if (new URL(req.url).origin !== req.headers.get('Origin')) return json(403, { error: 'Not allowed' });
  if (!env.TURNSTILE_SECRET || !env.HUMAN_SECRET) return json(503, { error: 'Bot protection is not set up' });
  let body: { token?: unknown; purpose?: unknown };
  try { body = await req.json(); } catch { return json(400, { error: 'Invalid request' }); }
  const purpose = String(body.purpose ?? '');
  const token = String(body.token ?? '');
  if (!PURPOSES.includes(purpose) || !token || token.length > 4096) return json(400, { error: 'Invalid request' });

  const form = new FormData();
  form.append('secret', env.TURNSTILE_SECRET);
  form.append('response', token);
  const ip = req.headers.get('CF-Connecting-IP');
  if (ip) form.append('remoteip', ip);
  const check = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form })
    .then((r) => r.json() as Promise<{ success?: boolean; hostname?: string }>).catch(() => null);
  if (!check?.success || (check.hostname && check.hostname !== new URL(req.url).hostname)) return json(403, { error: 'Please confirm you are not a robot and try again' });

  const nonce = hex(crypto.getRandomValues(new Uint8Array(16)).buffer as ArrayBuffer);
  const exp = Math.floor(Date.now() / 1000) + 300;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.HUMAN_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${nonce}.${exp}.${purpose}`)));
  return json(200, { pass: `${nonce}.${exp}.${purpose}.${sig}` });
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === '/api/human') return human(req, env);
    if (url.pathname === '/api/describe') return describe(req, env);
    if (url.pathname === '/api/enhance') return enhance(req, env);
    if (url.pathname.startsWith('/api/')) return json(404, { error: 'Not found' });
    return env.ASSETS.fetch(req);
  },
};
