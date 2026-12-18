/**
 * Asks the shop's own Worker (/api/describe, staff only) to read a product photo and suggest
 * catalogue fields. The photo is sent small (about 768 px) and only for this reading; nothing is stored.
 * Price, weight, purity and whether stones are real are never suggested (see worker/describe.ts).
 */
import { asset } from '../utils/format';

export interface PhotoSuggestion {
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

/** A small JPEG copy of the photo, as a data URL. */
async function smallCopy(url: string): Promise<string> {
  const res = await fetch(asset(url), { mode: 'cors' }).catch(() => null);
  if (!res?.ok) throw new Error('The photo could not be opened');
  const bmp = await createImageBitmap(await res.blob()).catch(() => {
    throw new Error('The photo could not be read');
  });
  const scale = Math.min(1, 768 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fff'; // see-through cut-outs read better on white
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return c.toDataURL('image/jpeg', 0.85);
}

/**
 * Short values read from the photo are shown in Title Case: the first letter of every word is a
 * capital, and so is the letter after a hyphen ("antique gold-tone" becomes "Antique Gold-Tone").
 * Short all-capital words such as CZ or AD stay as they are.
 */
export function titleCase(v: string): string {
  return v.trim().replace(/\s+/g, ' ').split(' ').map((w) => w.split('-').map((part) => {
    if (!part) return part;
    if (part.length <= 2 && part === part.toUpperCase() && /[A-Z]/.test(part)) return part;
    return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
  }).join('-')).join(' ');
}

export async function readPhoto(url: string, categories: string[], token: string | null, kind?: string): Promise<PhotoSuggestion> {
  const image = await smallCopy(url);
  const res = await fetch('/api/describe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ image, categories, kind }),
  }).catch(() => null);
  const body = (await res?.json().catch(() => null)) as { suggestion?: PhotoSuggestion; error?: string } | null;
  if (!res?.ok || !body?.suggestion) {
    throw new Error(body?.error ?? (res?.status === 404 ? 'Photo reading is not available here' : 'The photo could not be read. Please fill the details by hand.'));
  }
  const t = body.suggestion;
  return { ...t, name: titleCase(t.name ?? ''), colour: titleCase(t.colour ?? ''), stone_type: titleCase(t.stone_type ?? ''), finish: titleCase(t.finish ?? '') };
}
