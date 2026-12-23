/**
 * Prepares a photo in the browser before upload: checks the type, scales it down
 * to a sensible size and re-encodes it (keeping transparency for cut-outs).
 * No faces are changed or "enhanced": pixels are only resized.
 *
 * Any size of phone photo is accepted: it is shrunk here, so what is stored is a few hundred KB.
 * WebP where the browser can make it; Safari on iPhone/iPad cannot, so there it becomes a JPEG
 * (or a PNG for transparent cut-outs). If it is still too big for storage, it is made smaller again.
 */
export const MAX_SIDE: Record<string, number> = { product: 1600, jewellery: 1400, model: 2000, showroom: 2400, brand: 800, proof: 1600, banner: 2000 };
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

const encode = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob | null>((res) => canvas.toBlob(res, type, quality));

export async function prepareImage(file: File, kind: string): Promise<PreparedImage> {
  if (!ACCEPT.includes(file.type)) throw new Error('Use a WebP, JPEG or PNG image');
  const bmp = await createImageBitmap(file).catch(() => {
    throw new Error('This image could not be read');
  });
  const max = MAX_SIDE[kind] ?? 1600;
  let scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const draw = () => {
    canvas.width = Math.max(1, Math.round(bmp.width * scale));
    canvas.height = Math.max(1, Math.round(bmp.height * scale));
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  };
  draw();
  // sample the alpha channel to tell cut-outs from photos
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  let hasAlpha = false;
  for (let i = 3; i < data.length; i += 4 * 97) if (data[i] < 250) { hasAlpha = true; break; }

  // up to four rounds: if a file is still too big, draw it a little smaller and try again
  try {
    for (let round = 0; round < 4; round++) {
      if (round > 0) { scale *= 0.75; draw(); }
      for (const quality of [0.86, 0.75, 0.6]) {
        const webp = await encode(canvas, 'image/webp', quality);
        if (!webp || webp.type !== 'image/webp') break; // this browser cannot make WebP
        if (webp.size <= LIMIT) return { blob: webp, width: canvas.width, height: canvas.height, type: 'image/webp', hasAlpha };
      }
      // no WebP (Safari): a JPEG for photos, a PNG when there is transparency to keep
      if (hasAlpha) {
        const png = await encode(canvas, 'image/png');
        if (png && png.size <= LIMIT) return { blob: png, width: canvas.width, height: canvas.height, type: 'image/png', hasAlpha };
      } else {
        for (const quality of [0.88, 0.78, 0.65]) {
          const jpg = await encode(canvas, 'image/jpeg', quality);
          if (jpg && jpg.size <= LIMIT) return { blob: jpg, width: canvas.width, height: canvas.height, type: 'image/jpeg', hasAlpha };
        }
      }
    }
  } finally {
    bmp.close();
  }
  throw new Error('This photo could not be made small enough. Please try another one.');
}
