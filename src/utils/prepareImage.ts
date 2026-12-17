/**
 * Prepares a photo in the browser before upload: checks the type, scales it down
 * to a sensible size and re-encodes it as WebP (keeping transparency for cut-outs).
 * No faces are changed or "enhanced": pixels are only resized.
 */
export const MAX_SIDE: Record<string, number> = { product: 1600, jewellery: 1400, model: 2000, showroom: 2400, brand: 800, proof: 1600 };
/** Storage takes files up to 5 MB; stay well under it. */
const LIMIT = 4.5 * 1024 * 1024;
const ACCEPT = ['image/webp', 'image/jpeg', 'image/png'];

export interface PreparedImage {
  blob: Blob;
  width: number;
  height: number;
  type: string;
  /** true when the image has transparent pixels (needed for jewellery cut-outs) */
  hasAlpha: boolean;
}

export async function prepareImage(file: File, kind: string): Promise<PreparedImage> {
  if (!ACCEPT.includes(file.type)) throw new Error('Use a WebP, JPEG or PNG image');
  if (file.size > 40 * 1024 * 1024) throw new Error('This file is too large (over 40 MB)');
  const bmp = await createImageBitmap(file).catch(() => {
    throw new Error('This image could not be read');
  });
  const max = MAX_SIDE[kind] ?? 1600;
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * scale));
  const h = Math.max(1, Math.round(bmp.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  // sample the alpha channel to tell cut-outs from photos
  const data = ctx.getImageData(0, 0, w, h).data;
  let hasAlpha = false;
  for (let i = 3; i < data.length; i += 4 * 97) if (data[i] < 250) { hasAlpha = true; break; }
  // a phone photo of any size comes out a few hundred KB; lower the quality only if it is still too big
  let blob: Blob | null = null;
  for (const quality of [0.86, 0.75, 0.6]) {
    blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/webp', quality));
    if (!blob || blob.type !== 'image/webp' || blob.size <= LIMIT) break;
  }
  if (!blob || blob.type !== 'image/webp') {
    // very old browsers: keep the original format, if it fits
    if (file.size > LIMIT) throw new Error('This photo is too large for this browser. Please choose one under 4.5 MB.');
    return { blob: file, width: w, height: h, type: file.type, hasAlpha };
  }
  if (blob.size > LIMIT) throw new Error('This photo is too detailed to shrink under 5 MB. Please choose a smaller one.');
  return { blob, width: w, height: h, type: 'image/webp', hasAlpha };
}

