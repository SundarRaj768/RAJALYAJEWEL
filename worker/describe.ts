// Suggests catalogue fields for a product from its photo, for shop staff only.
// The model is Gemma 4 (Apache 2.0) on Cloudflare Workers AI, inside the free daily allowance:
// on the Workers Free plan, use beyond it fails with an error and is never billed.
// It only describes what the photo shows. Price, weight, purity, hallmark and whether stones are
// real can't be seen in a photo, so they are never suggested and such wording is removed.

import { json } from './http';
import type { Env } from './index';

const MODEL = '@cf/google/gemma-4-26b-a4b-it';
export const STYLES = ['temple', 'kundan', 'diamond', 'traditional', 'bridal', 'antique', 'contemporary'];
export const OCCASIONS = ['daily', 'office', 'festive', 'party', 'wedding'];
/** Claims a photo can't support (purity, hallmark, real stones, weight, price): such sentences are dropped. */
const CLAIM = /\b(\d{2}\s?(k|kt|ct|carat|karat)|carat|karat|hallmark|bis\b|certified|certificate|genuine|natural|real|authentic|pure gold|solid gold|916|grams?|weight|₹|rs\.?|price|cost)/i;

export interface Suggestion {
  category: string;
  name: string;
  description: string;
  design_style: string;
  occasion: string;
  colour: string;
  stone_type: string;
  finish: string;
  alt: string;
}

const clean = (v: unknown, max: number) => String(v ?? '').replace(/<[^>]*>/g, '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
const noClaims = (text: string) => text.split(/(?<=[.!?])\s+/).filter((s) => s && !CLAIM.test(s)).join(' ');
const pick = (v: unknown, list: string[], fallback: string) => {
  const x = String(Array.isArray(v) ? v[0] : v ?? '').toLowerCase().trim();
  return list.includes(x) ? x : fallback;
};

/** The model's reply, cut down to safe, known values. */
export function tidy(raw: unknown, categories: string[]): Suggestion {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const list = (v: unknown) => (Array.isArray(v) ? v.map((x) => clean(x, 30)).filter(Boolean).join(', ') : clean(v, 120));
  return {
    category: pick(o.category, categories, ''),
    name: noClaims(clean(o.name, 80)).replace(/[.]$/, ''),
    description: noClaims(clean(o.description, 600)),
    design_style: pick(o.design_style ?? o.style, STYLES, ''),
    occasion: pick(o.occasion, OCCASIONS, ''),
    colour: noClaims(list(o.colours ?? o.colour)),
    stone_type: noClaims(list(o.stones ?? o.stone_type)),
    finish: noClaims(clean(o.finish, 80)),
    alt: noClaims(clean(o.alt, 160)),
  };
}

const prompt = (categories: string[]) => `You catalogue jewellery for an Indian jewellery shop. Look only at the jewellery, not the person, clothes or background.
If several pieces are worn, describe the main one (the largest, usually the necklace) unless the user names a kind.
Reply with JSON only:
{"category": one of [${categories.join(', ')}],
 "name": "3-6 words, title case, e.g. Lakshmi Temple Pearl Necklace",
 "description": "2 short sentences on the design and how it looks",
 "design_style": one of [${STYLES.join(', ')}],
 "occasion": one of [${OCCASIONS.join(', ')}],
 "colours": ["gold", "red", ...],
 "stones": ["red stones", "green stones", "pearl drops", ...] (say how they look, e.g. "red stones", never what they are made of),
 "finish": "e.g. antique gold-tone, polished gold-tone, silver-tone",
 "alt": "one line describing the photo for screen readers"}
Never mention purity, carat, karat, hallmark, weight, price, or whether gold or stones are real, natural or certified.`;

export async function isStaff(req: Request, env: Env) {
  const auth = req.headers.get('Authorization') ?? '';
  if (!/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(auth) || !env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) return false;
  const r = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/is_staff`, {
    method: 'POST',
    headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, Authorization: auth, 'Content-Type': 'application/json' },
    body: '{}',
  }).catch(() => null);
  return !!r?.ok && (await r.json().catch(() => false)) === true;
}

export async function describe(req: Request, env: Env) {
  if (req.method !== 'POST') return json(405, { error: 'Method not allowed' });
  if (new URL(req.url).origin !== req.headers.get('Origin')) return json(403, { error: 'Not allowed' });
  if (!env.AI) return json(503, { error: 'Photo reading is not set up' });
  if (!(await isStaff(req, env))) return json(403, { error: 'Sign in to the admin first' });
  let body: { image?: unknown; categories?: unknown; kind?: unknown };
  try { body = await req.json(); } catch { return json(400, { error: 'Invalid request' }); }
  const image = String(body.image ?? '');
  if (!/^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/.test(image) || image.length > 1_500_000) return json(400, { error: 'Send a JPEG, WebP or PNG photo under 1 MB' });
  const categories = (Array.isArray(body.categories) ? body.categories : []).map((c) => clean(c, 40).toLowerCase()).filter(Boolean).slice(0, 30);
  if (!categories.length) return json(400, { error: 'Invalid request' });
  const kind = categories.includes(String(body.kind)) ? String(body.kind) : '';

  try {
    const out = (await env.AI.run(MODEL, {
      messages: [
        { role: 'system', content: prompt(categories) },
        { role: 'user', content: [
          { type: 'text', text: kind ? `Describe the ${kind} in this photo for the shop catalogue.` : 'Describe the jewellery in this photo for the shop catalogue.' },
          { type: 'image_url', image_url: { url: image } },
        ] },
      ],
      max_tokens: 500,
      response_format: { type: 'json_object' },
      chat_template_kwargs: { enable_thinking: false },
    })) as { choices?: { message?: { content?: string } }[]; response?: string };
    const text = out.choices?.[0]?.message?.content ?? out.response ?? '';
    const parsed = JSON.parse(text.replace(/^```(json)?|```$/g, '').trim());
    return json(200, { suggestion: tidy(parsed, categories) });
  } catch (e) {
    const msg = String((e as Error)?.message ?? e);
    // the free daily allowance is used up (or the model is busy): say so plainly
    if (/429|limit|quota|neuron|capacity/i.test(msg)) return json(429, { error: "Today's free photo reading is used up. Fill the details by hand, or try again tomorrow." });
    return json(502, { error: 'The photo could not be read. Please fill the details by hand.' });
  }
}
