/**
 * Prepares a photo in the browser before upload: checks the type, scales it down
 * to a sensible size and re-encodes it as WebP (keeping transparency for cut-outs).
 * No faces are changed or "enhanced": pixels are only resized.
 */
export const MAX_SIDE: Record<string, number> = { product: 1600, jewellery: 1400, model: 2000, showroom: 2400, brand: 800 };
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
  if (file.size > 25 * 1024 * 1024) throw new Error('This file is too large (over 25 MB)');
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
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/webp', 0.86));
  if (!blob || blob.type !== 'image/webp') {
    // very old browsers: keep the original format
    return { blob: file, width: w, height: h, type: file.type, hasAlpha };
  }
  return { blob, width: w, height: h, type: 'image/webp', hasAlpha };
}

/** Quote a CSV field. */
const q = (v: unknown) => {
  const s = v == null ? '' : String(v);
  // guard against spreadsheet formula injection
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
export const toCsv = (rows: Record<string, unknown>[], cols: string[]) => [cols.join(','), ...rows.map((r) => cols.map((c) => q(r[c])).join(','))].join('\r\n');

/** Minimal RFC 4180 parser (quoted fields, commas and new lines inside quotes). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let f = '';
  let quoted = false;
  const src = text.replace(/^﻿/, '');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { f += '"'; i++; }
      else if (ch === '"') quoted = false;
      else f += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(f); f = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(f); f = '';
      if (row.some((x) => x !== '')) rows.push(row);
      row = [];
    } else f += ch;
  }
  row.push(f);
  if (row.some((x) => x !== '')) rows.push(row);
  return rows;
}

/** Offers a file to the user: a download where allowed, otherwise the text to copy. */
export function offerFile(name: string, text: string): 'downloaded' | 'blocked' {
  try {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿', text], { type: 'text/csv;charset=utf-8' }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    return 'downloaded';
  } catch {
    return 'blocked';
  }
}
