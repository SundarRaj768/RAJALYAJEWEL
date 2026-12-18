/**
 * Makes a see-through try-on image from a product photo, in the browser and for free:
 * the plain background (white, cream, pink, velvet…) is found from the photo's edges and
 * removed by filling in from the borders, so the jewellery (pearls included) stays whole.
 * A photo whose background is not plain is refused rather than cut badly.
 * Also works out where the piece sits on the model ("auto-fit").
 */
import type { TryOnAssetInput } from '../tryon/engine/assets';
import type { TryOnSlot } from '../tryon/engine/scene';
import { defaultPlacement } from '../tryon/engine/assets';

export interface Cutout {
  /** RGBA pixels of the cut-out, cropped to the piece */
  data: ImageData;
  /** the original photo already had a see-through background */
  wasTransparent: boolean;
}

const MAX = 1400;

/** Kind of piece → where it goes on the model. Kinds that she can't wear here give null. */
export function slotFor(category: string): TryOnSlot | null {
  switch (category) {
    case 'necklaces': case 'chains': case 'pendants': case 'bridal': return 'necklace';
    case 'earrings': return 'earrings';
    case 'bangles': return 'bangles';
    case 'rings': return 'ring';
    case 'bracelets': return 'bracelet';
    default: return null;
  }
}

const dist = (d: Uint8ClampedArray, i: number, c: number[]) => Math.hypot(d[i] - c[0], d[i + 1] - c[1], d[i + 2] - c[2]);

/** Removes a plain background. Pure function over pixels so it can be tested without a browser. */
export function removePlainBackground(img: ImageData, opts = { tight: 18, soft: 34 }): Cutout | { error: string } {
  const { width: w, height: h, data: src } = img;
  const d = new Uint8ClampedArray(src);
  // already see-through: keep it as it is
  const corners = [0, w - 1, (h - 1) * w, h * w - 1].map((p) => d[p * 4 + 3]);
  if (corners.every((a) => a < 24)) return { data: crop(new ImageData(d, w, h)), wasTransparent: true };

  // the background colour: the middle value of the edge pixels, and how many edge pixels are close to it
  const edge: number[] = [];
  for (let x = 0; x < w; x += 2) edge.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y += 2) edge.push(y * w, y * w + w - 1);
  const ch = (k: number) => edge.map((p) => d[p * 4 + k]).sort((a, b) => a - b)[edge.length >> 1];
  const bg = [ch(0), ch(1), ch(2)];
  const plain = edge.filter((p) => dist(d, p * 4, bg) < opts.soft).length / edge.length;
  if (plain < 0.85) return { error: 'The background of this photo is not plain, so it could not be removed. Use a photo on a plain background, or upload a cut-out in Try-On Assets.' };

  // fill in from the borders through pixels close to the background colour; the piece stops the fill
  const seen = new Uint8Array(w * h);
  const stack: number[] = [];
  for (const p of edge) if (dist(d, p * 4, bg) < opts.soft) { seen[p] = 1; stack.push(p); }
  for (let x = 1; x < w; x += 2) for (const p of [x, (h - 1) * w + x]) if (!seen[p] && dist(d, p * 4, bg) < opts.soft) { seen[p] = 1; stack.push(p); }
  for (let y = 1; y < h; y += 2) for (const p of [y * w, y * w + w - 1]) if (!seen[p] && dist(d, p * 4, bg) < opts.soft) { seen[p] = 1; stack.push(p); }
  while (stack.length) {
    const p = stack.pop()!;
    const x = p % w, y = (p / w) | 0;
    const next = [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1];
    for (const q of next) {
      if (q < 0 || seen[q]) continue;
      if (dist(d, q * 4, bg) < opts.soft) { seen[q] = 1; stack.push(q); }
    }
  }
  // background pixels become see-through; those only a little off the background colour fade softly (smooth edges)
  let kept = 0;
  for (let p = 0; p < w * h; p++) {
    if (!seen[p]) { kept++; continue; }
    const t = dist(d, p * 4, bg);
    d[p * 4 + 3] = t <= opts.tight ? 0 : Math.round(d[p * 4 + 3] * ((t - opts.tight) / (opts.soft - opts.tight)));
  }
  if (kept / (w * h) > 0.9) return { error: 'The piece could not be told apart from its background. Use a photo on a plain, contrasting background, or upload a cut-out in Try-On Assets.' };
  if (kept / (w * h) < 0.003) return { error: 'No piece was found in this photo.' };
  return { data: crop(new ImageData(d, w, h)), wasTransparent: false };
}

/** Crops to the visible piece with a small margin. */
function crop(img: ImageData): ImageData {
  const { width: w, height: h, data: d } = img;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 16) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return img;
  const m = 2;
  x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m); x1 = Math.min(w - 1, x1 + m); y1 = Math.min(h - 1, y1 + m);
  const cw = x1 - x0 + 1, chh = y1 - y0 + 1;
  const out = new Uint8ClampedArray(cw * chh * 4);
  for (let y = 0; y < chh; y++) out.set(d.subarray(((y + y0) * w + x0) * 4, ((y + y0) * w + x0 + cw) * 4), y * cw * 4);
  return new ImageData(out, cw, chh);
}

/** For a pair of earrings photographed together, keeps the left one (the model shows it on both ears). */
export function oneEarring(img: ImageData): ImageData {
  const { width: w, height: h, data: d } = img;
  const cols = new Array(w).fill(0);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 40) cols[x]++;
  // an empty column band near the middle means two earrings side by side
  const mid = w >> 1;
  let gap = -1;
  for (let r = 0; r < w * 0.3 && gap < 0; r++) for (const x of [mid - r, mid + r]) if (x > 0 && x < w - 1 && cols[x] === 0) { gap = x; break; }
  if (gap < 0) return img;
  const left = new Uint8ClampedArray(d);
  for (let y = 0; y < h; y++) for (let x = gap; x < w; x++) left[(y * w + x) * 4 + 3] = 0;
  return crop(new ImageData(left, w, h));
}

/**
 * A necklace photographed flat lies in a wide V, but worn, its two chain ends go up around the
 * neck. This draws the top of the photo in toward the middle (the top row to `top` of its width,
 * easing back to full width by 60% of the height), so the chain meets the neck while the pendant
 * keeps its true shape. The image keeps its size.
 */
export const NECK_TAPER = 0.62;
export function taperNecklace(img: ImageData, top = NECK_TAPER): ImageData {
  const { width: w, height: h, data: d } = img;
  const out = new Uint8ClampedArray(d.length);
  const cx = (w - 1) / 2;
  const reach = h * 0.6;
  for (let y = 0; y < h; y++) {
    const t = Math.min(1, y / reach);
    const k = top + (1 - top) * (t * t * (3 - 2 * t));
    for (let x = 0; x < w; x++) {
      const sx = cx + (x - cx) / k;
      const x0 = Math.floor(sx), f = sx - x0;
      if (x0 < 0 || x0 + 1 >= w) continue;
      const i = (y * w + x) * 4, i0 = (y * w + x0) * 4, i1 = i0 + 4;
      for (let c = 0; c < 4; c++) out[i + c] = d[i0 + c] * (1 - f) + d[i1 + c] * f;
    }
  }
  return new ImageData(out, w, h);
}

/**
 * Where the piece sits on the model. Sizes are in her face heights (the engine's unit).
 * Necklaces (measured before the taper above): the pendant keeps the size that makes the flat
 * chain ends 0.85 face heights apart; after the taper they sit about 0.53 apart, on the sides of
 * the neck, starting a little above its hollow.
 */
export function autoFit(slot: TryOnSlot, img: ImageData): Pick<TryOnAssetInput, 'aspect' | 'scale' | 'dx' | 'dy' | 'rot'> {
  const { width: w, height: h, data: d } = img;
  const aspect = Math.round((h / w) * 1000) / 1000;
  if (slot === 'necklace') {
    // how wide the chain is near its top (rows in the top 8%)
    const band = Math.max(2, Math.round(h * 0.08));
    let x0 = w, x1 = -1;
    for (let y = 0; y < band; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 60) { if (x < x0) x0 = x; if (x > x1) x1 = x; }
    const top = x1 > x0 ? (x1 - x0) / w : 1;
    const scale = Math.min(2, Math.max(0.6, 0.85 / Math.max(0.3, top)));
    return { aspect, scale: Math.round(scale * 1000) / 1000, dx: 0, dy: -0.22, rot: 0 };
  }
  if (slot === 'earrings') {
    // about 0.22 face heights wide, but never longer than 0.45 face heights
    const scale = Math.min(0.22, 0.45 / aspect);
    return { aspect, scale: Math.round(scale * 1000) / 1000, dx: -0.03, dy: 0.02, rot: 0 };
  }
  return { aspect, ...defaultPlacement(slot, aspect) };
}

/** Loads a photo (an uploaded URL) into pixels, no larger than 1400 px. */
export async function loadPixels(url: string): Promise<ImageData> {
  const res = await fetch(url, { mode: 'cors' }).catch(() => null);
  if (!res?.ok) throw new Error('The photo could not be opened');
  const bmp = await createImageBitmap(await res.blob());
  const s = Math.min(1, MAX / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * s));
  c.height = Math.max(1, Math.round(bmp.height * s));
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return ctx.getImageData(0, 0, c.width, c.height);
}

/** The cut-out as a PNG file (see-through). */
export async function toPng(img: ImageData): Promise<Blob> {
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  c.getContext('2d')!.putImageData(img, 0, 0);
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png'));
  if (!blob) throw new Error('The cut-out could not be made');
  return blob;
}

/** A ready try-on image for a product photo: the see-through file and where it sits on her. */
/** Notes on a try-on image made by makeTryOn; an older automatic one is made again on save. */
export const AUTO_NOTE = 'Made automatically from the product photo (v2). Adjust it here if needed.';
export const isOldAuto = (notes: string | null | undefined) => !!notes?.startsWith('Made automatically') && notes !== AUTO_NOTE;

export async function makeTryOn(url: string, slot: TryOnSlot): Promise<{ png: Blob; fit: ReturnType<typeof autoFit>; width: number; height: number }> {
  const cut = removePlainBackground(await loadPixels(url));
  if ('error' in cut) throw new Error(cut.error);
  const img = slot === 'earrings' ? oneEarring(cut.data) : cut.data;
  const fit = autoFit(slot, img);
  const worn = slot === 'necklace' ? taperNecklace(img) : img;
  return { png: await toPng(worn), fit, width: worn.width, height: worn.height };
}
