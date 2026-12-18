/**
 * Bending a necklace: each end of the chain can be pulled on its own (one side of her neck is
 * higher when her head is tilted), and the chain follows smoothly while the pendant stays where
 * it is. The bend is drawn in the browser by splitting the image into small triangles and moving
 * their corners, then saved as a new see-through image: no service is used.
 */
import type { TryOnAssetInput } from '../tryon/engine/assets';

export interface Pt { x: number; y: number }
/** how far each chain end is pulled, in pixels of the original image */
export interface Bend { l: Pt; r: Pt }
export const NO_BEND: Bend = { l: { x: 0, y: 0 }, r: { x: 0, y: 0 } };
export const isBent = (b: Bend) => Math.hypot(b.l.x, b.l.y) + Math.hypot(b.r.x, b.r.y) > 0.5;

type Img = HTMLImageElement | HTMLCanvasElement | ImageBitmap;
const sizeOf = (img: Img) => ('naturalWidth' in img ? { w: img.naturalWidth, h: img.naturalHeight } : { w: img.width, h: img.height });
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Where the two chain ends are: the outermost solid pixels near the top of the image. */
export function chainEnds(img: Img): { l: Pt; r: Pt } {
  const { w, h } = sizeOf(img);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(img, 0, 0);
  const band = Math.max(2, Math.round(h * 0.1));
  const d = x.getImageData(0, 0, w, band).data;
  let l: Pt | null = null, r: Pt | null = null;
  for (let yy = 0; yy < band; yy++) for (let xx = 0; xx < w; xx++) {
    if (d[(yy * w + xx) * 4 + 3] <= 60) continue;
    if (!l || xx < l.x) l = { x: xx, y: yy };
    if (!r || xx > r.x) r = { x: xx, y: yy };
  }
  return { l: l ?? { x: w * 0.1, y: 0 }, r: r ?? { x: w * 0.9, y: 0 } };
}

/** How a point of the image moves: each end pulls its own side, fading out toward the middle and the pendant. */
export function shift(u: number, v: number, b: Bend): Pt {
  const fall = 1 - smooth(0, 0.75, v);
  const wl = fall * (1 - smooth(0.3, 0.7, u)), wr = fall * smooth(0.3, 0.7, u);
  return { x: b.l.x * wl + b.r.x * wr, y: b.l.y * wl + b.r.y * wr };
}

/** Space added round the image so a pulled end is never cut off. */
export function padFor(b: Bend) {
  const side = Math.ceil(Math.max(Math.abs(b.l.x), Math.abs(b.r.x))) + 2;
  return { x: side, top: Math.ceil(Math.max(0, -b.l.y, -b.r.y)) + 2, bottom: Math.ceil(Math.max(0, b.l.y, b.r.y)) + 2 };
}

const N = 22; // triangles: N × N cells, two each

/** The bent image, larger by `pad` on each side. */
export function bendImage(img: Img, b: Bend): { canvas: HTMLCanvasElement; pad: ReturnType<typeof padFor> } {
  const { w, h } = sizeOf(img);
  const pad = padFor(b);
  const c = document.createElement('canvas');
  c.width = w + pad.x * 2; c.height = h + pad.top + pad.bottom;
  const ctx = c.getContext('2d')!;
  const src = (i: number, j: number): Pt => ({ x: (i / N) * w, y: (j / N) * h });
  const dst = (i: number, j: number): Pt => { const s = shift(i / N, j / N, b); return { x: (i / N) * w + s.x + pad.x, y: (j / N) * h + s.y + pad.top }; };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    tri(ctx, img, src(i, j), src(i + 1, j), src(i, j + 1), dst(i, j), dst(i + 1, j), dst(i, j + 1));
    tri(ctx, img, src(i + 1, j), src(i + 1, j + 1), src(i, j + 1), dst(i + 1, j), dst(i + 1, j + 1), dst(i, j + 1));
  }
  return { canvas: c, pad };
}

/** Draws one triangle of the image, stretched from s0 s1 s2 onto d0 d1 d2 (slightly enlarged so no seams show). */
function tri(ctx: CanvasRenderingContext2D, img: Img, s0: Pt, s1: Pt, s2: Pt, d0: Pt, d1: Pt, d2: Pt) {
  const den = s0.x * (s1.y - s2.y) + s1.x * (s2.y - s0.y) + s2.x * (s0.y - s1.y);
  if (Math.abs(den) < 1e-9) return;
  // affine map: x' = a x + c y + e, y' = b x + d y + f
  const a = (d0.x * (s1.y - s2.y) + d1.x * (s2.y - s0.y) + d2.x * (s0.y - s1.y)) / den;
  const c = (d0.x * (s2.x - s1.x) + d1.x * (s0.x - s2.x) + d2.x * (s1.x - s0.x)) / den;
  const e = (d0.x * (s1.x * s2.y - s2.x * s1.y) + d1.x * (s2.x * s0.y - s0.x * s2.y) + d2.x * (s0.x * s1.y - s1.x * s0.y)) / den;
  const bb = (d0.y * (s1.y - s2.y) + d1.y * (s2.y - s0.y) + d2.y * (s0.y - s1.y)) / den;
  const d = (d0.y * (s2.x - s1.x) + d1.y * (s0.x - s2.x) + d2.y * (s1.x - s0.x)) / den;
  const f = (d0.y * (s1.x * s2.y - s2.x * s1.y) + d1.y * (s2.x * s0.y - s0.x * s2.y) + d2.y * (s0.x * s1.y - s1.x * s0.y)) / den;
  const cx = (d0.x + d1.x + d2.x) / 3, cy = (d0.y + d1.y + d2.y) / 3;
  const grow = (p: Pt) => { const dx = p.x - cx, dy = p.y - cy, l = Math.hypot(dx, dy) || 1; return { x: p.x + (dx / l) * 0.7, y: p.y + (dy / l) * 0.7 }; };
  const [g0, g1, g2] = [grow(d0), grow(d1), grow(d2)];
  ctx.save();
  ctx.beginPath(); ctx.moveTo(g0.x, g0.y); ctx.lineTo(g1.x, g1.y); ctx.lineTo(g2.x, g2.y); ctx.closePath(); ctx.clip();
  ctx.setTransform(a, bb, c, d, e, f);
  ctx.drawImage(img, 0, 0);
  ctx.restore();
}

/**
 * Placement of the bent image so the unbent parts stay exactly where they were: it is wider by the
 * side padding and starts higher by the top padding. Units are those of the placement (the image's
 * width is `scale`).
 */
export function bentPlacement(a: Pick<TryOnAssetInput, 'scale' | 'dy' | 'aspect'>, w: number, pad: ReturnType<typeof padFor>, bentW: number, bentH: number) {
  const unit = a.scale / w;
  return { scale: Math.round(bentW * unit * 10000) / 10000, dy: Math.round((a.dy - pad.top * unit) * 10000) / 10000, aspect: Math.round((bentH / bentW) * 1000) / 1000 };
}
