// "AI finish" for the try-on editor, for shop staff only: our own picture of the model wearing a
// piece (the real product photo placed on her) is sent with the piece alone to FLUX.2 [klein] 4B on
// Cloudflare Workers AI, which blends it in (contact shadows, light) and returns a new photo.
// It runs inside the free daily allowance (roughly 100 neurons a photo of the 10,000 a day): on the
// Workers Free plan, use beyond it fails with an error and is never billed.
// The result is a preview for the owner to check by eye: an AI can change small details of a piece,
// so nothing it makes is shown to shoppers without the owner choosing it.

import { json } from './http';
import { isStaff } from './describe';
import type { Env } from './index';

const MODEL = '@cf/black-forest-labs/flux-2-klein-4b';
const KINDS: Record<string, string> = {
  necklace: 'necklace, resting naturally on her skin and collarbone, the chain going around her neck',
  earrings: 'earrings, hanging naturally from her earlobes',
  ring: 'ring, sitting naturally on her finger',
  bracelet: 'bracelet, sitting naturally on her wrist',
  bangles: 'bangles, sitting naturally on her wrist',
};
/** Photos the model accepts: under 512 px a side, so under ~600 kB. */
const MAX_BYTES = 600_000;
/** The model photos are 1080 × 1690; the finished photo keeps that shape. */
export const OUT = { width: 768, height: 1200 };

export const enhancePrompt = (kind: string) => `Image 0 is a photo of a woman wearing a piece of jewellery. Image 1 shows the same piece of jewellery alone.
Edit image 0 only: make the ${KINDS[kind] ?? KINDS.necklace}, with soft contact shadows and warm light that matches the photo, so it looks truly worn.
Keep the jewellery design exactly as in image 1: the same shape, motifs, stones, colours and pearls, the same size and position. Do not add other jewellery.
Keep her face, hair, skin, clothes, pose and the background exactly the same. A clean, sharp, professional jewellery photograph.`;

const isImage = (f: unknown): f is File => typeof f === 'object' && f !== null && 'arrayBuffer' in f && /^image\/(jpeg|png|webp)$/.test((f as File).type) && (f as File).size > 0 && (f as File).size <= MAX_BYTES;

export async function enhance(req: Request, env: Env) {
  if (req.method !== 'POST') return json(405, { error: 'Method not allowed' });
  if (new URL(req.url).origin !== req.headers.get('Origin')) return json(403, { error: 'Not allowed' });
  if (!env.AI) return json(503, { error: 'AI finishing is not set up' });
  if (!(await isStaff(req, env))) return json(403, { error: 'Sign in to the admin first' });
  let form: FormData;
  try { form = await req.formData(); } catch { return json(400, { error: 'Invalid request' }); }
  const scene = form.get('scene'), piece = form.get('piece');
  const kind = String(form.get('kind') ?? 'necklace');
  if (!isImage(scene) || !isImage(piece) || !KINDS[kind]) return json(400, { error: 'Send the two pictures as JPEG, PNG or WebP under 600 kB' });

  const out = new FormData();
  out.append('prompt', enhancePrompt(kind));
  out.append('input_image_0', scene, 'scene');
  out.append('input_image_1', piece, 'piece');
  out.append('width', String(OUT.width));
  out.append('height', String(OUT.height));
  // a Response serialises the form and gives the multipart boundary
  const body = new Response(out);
  try {
    const r = (await env.AI.run(MODEL, { multipart: { body: body.body, contentType: body.headers.get('content-type') } })) as { image?: string };
    const image = String(r?.image ?? '');
    if (!/^[A-Za-z0-9+/=]+$/.test(image) || image.length < 1000) return json(502, { error: 'The AI did not return a photo. Please try again.' });
    const type = image.startsWith('iVBOR') ? 'image/png' : image.startsWith('UklGR') ? 'image/webp' : 'image/jpeg';
    return json(200, { image: `data:${type};base64,${image}` });
  } catch (e) {
    const msg = String((e as Error)?.message ?? e);
    if (/429|limit|quota|neuron|capacity/i.test(msg)) return json(429, { error: "Today's free AI finishing is used up. Please try again tomorrow." });
    return json(502, { error: 'The AI could not finish this photo. Please try again.' });
  }
}
