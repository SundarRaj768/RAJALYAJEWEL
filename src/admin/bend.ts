/**
 * Shaping a necklace on the model. Dots sit along the chain: both chain ends, two points down each
 * side, and the pendant. Pulling any dot reshapes the chain around it while every other dot stays
 * where it is, so a chain can follow a tilted neck without the rest moving.
 *
 * The shape is computed with "as-rigid-as-possible" moving least squares (Schaefer, McPhail and
 * Warren, 2006): every small piece of the image is only moved and turned, never squashed, so the
 * chain bends like a real chain instead of collapsing. It runs in the browser on a grid of small
 * triangles, and the result is saved as a new see-through image: no service is used.
 */
import type { TryOnAssetInput } from '../tryon/engine/assets';

export interface Pt { x: number; y: number }
/** how far each dot is pulled, in pixels of the original image (missing ones are not pulled) */
export type Bend = Pt[];
export const NO_BEND: Bend = [];
export const isBent = (b: Bend) => b.some((m) => Math.hypot(m.x, m.y) > 0.5);
const moveOf = (b: Bend, i: number): Pt => b[i] ?? { x: 0, y: 0 };

type Img = HTMLImageElement | HTMLCanvasElement | ImageBitmap;
const sizeOf = (img: Img) => ('naturalWidth' in img ? { w: img.naturalWidth, h: img.naturalHeight } : { w: img.width, h: img.height });

/** Solid pixels of the image (alpha over 60), read once. */
function solidOf(img: Img) {
  const { w, h } = sizeOf(img);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(img, 0, 0);
  const d = x.getImageData(0, 0, w, h).data;
  return { w, h, at: (xx: number, yy: number) => d[(yy * w + xx) * 4 + 3] > 60 };
}

/**
 * Where the dots go on a necklace image, in its own pixels, in this order: left end, right end,
 * left side (upper, lower), right side (upper, lower), pendant. A side point that can't be found is
 * placed between its neighbours.
 */
export function chainHandles(img: Img): Pt[] {
  const s = solidOf(img);
  const { w, h } = s;
  const band = Math.max(2, Math.round(h * 0.1));
  let l: Pt | null = null, r: Pt | null = null;
  for (let y = 0; y < band; y++) for (let x = 0; x < w; x++) {
    if (!s.at(x, y)) continue;
    if (!l || x < l.x) l = { x, y };
    if (!r || x > r.x) r = { x, y };
  }
  const L = l ?? { x: w * 0.1, y: 0 }, R = r ?? { x: w * 0.9, y: 0 };
  // the two sides of the chain at a given height: the middle of the solid pixels left and right of centre
  const sides = (v: number): [Pt | null, Pt | null] => {
    const y = Math.min(h - 1, Math.round(h * v));
    let ls = 0, ln = 0, rs = 0, rn = 0;
    for (let x = 0; x < w; x++) if (s.at(x, y)) { if (x < w / 2) { ls += x; ln++; } else { rs += x; rn++; } }
    return [ln ? { x: ls / ln, y } : null, rn ? { x: rs / rn, y } : null];
  };
  const [lu, ru] = sides(0.3), [ll, rl] = sides(0.52);
  // the pendant: the middle of the solid pixels in the lowest fifth
  let px = 0, py = 0, pn = 0;
  for (let y = Math.round(h * 0.75); y < h; y += 2) for (let x = 0; x < w; x += 2) if (s.at(x, y)) { px += x; py += y; pn++; }
  const P = pn ? { x: px / pn, y: py / pn } : { x: w / 2, y: h * 0.85 };
  const mid = (a: Pt, b: Pt, t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  return [L, R, lu ?? mid(L, P, 0.33), ll ?? mid(L, P, 0.6), ru ?? mid(R, P, 0.33), rl ?? mid(R, P, 0.6), P];
}
/** Dot order in chainHandles. */
export const HANDLE = { leftEnd: 0, rightEnd: 1, leftUpper: 2, leftLower: 3, rightUpper: 4, rightLower: 5, pendant: 6 } as const;

/** Where point v goes when the dots p move to q: rigid moving least squares (alpha = 1). */
export function mlsRigid(v: Pt, p: Pt[], q: Pt[]): Pt {
  let sw = 0, psx = 0, psy = 0, qsx = 0, qsy = 0;
  const w: number[] = [];
  for (let i = 0; i < p.length; i++) {
    const d2 = (p[i].x - v.x) ** 2 + (p[i].y - v.y) ** 2;
    if (d2 < 1e-9) return { x: q[i].x, y: q[i].y };
    const wi = 1 / d2;
    w.push(wi); sw += wi;
    psx += wi * p[i].x; psy += wi * p[i].y; qsx += wi * q[i].x; qsy += wi * q[i].y;
  }
  const ps = { x: psx / sw, y: psy / sw }, qs = { x: qsx / sw, y: qsy / sw };
  let a = 0, b = 0;
  for (let i = 0; i < p.length; i++) {
    const ph = { x: p[i].x - ps.x, y: p[i].y - ps.y }, qh = { x: q[i].x - qs.x, y: q[i].y - qs.y };
    a += w[i] * (ph.x * qh.x + ph.y * qh.y);
    b += w[i] * (ph.x * qh.y - ph.y * qh.x);
  }
  const n = Math.hypot(a, b) || 1, cos = a / n, sin = b / n;
  const vx = v.x - ps.x, vy = v.y - ps.y;
  return { x: cos * vx - sin * vy + qs.x, y: sin * vx + cos * vy + qs.y };
}

const N = 24; // the image is moved as N × N cells, two triangles each

/** The grid of the image after the bend (in the image's own pixels, before padding). */
function bentGrid(w: number, h: number, handles: Pt[], b: Bend): Pt[][] {
  const q = handles.map((p, i) => { const m = moveOf(b, i); return { x: p.x + m.x, y: p.y + m.y }; });
  const g: Pt[][] = [];
  for (let j = 0; j <= N; j++) {
    const row: Pt[] = [];
    for (let i = 0; i <= N; i++) row.push(mlsRigid({ x: (i / N) * w, y: (j / N) * h }, handles, q));
    g.push(row);
  }
  return g;
}

/** Space added round the image so nothing pulled outside it is cut off (the same on both sides, to keep the middle). */
function padOf(g: Pt[][], w: number, h: number) {
  let x0 = 0, x1 = w, y0 = 0, y1 = h;
  for (const row of g) for (const p of row) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  return { x: Math.ceil(Math.max(-x0, x1 - w)) + 2, top: Math.ceil(-y0) + 2, bottom: Math.ceil(y1 - h) + 2 };
}
export type Pad = ReturnType<typeof padOf>;

/** The bent image, larger by `pad` on each side. */
export function bendImage(img: Img, handles: Pt[], b: Bend): { canvas: HTMLCanvasElement; pad: Pad } {
  const { w, h } = sizeOf(img);
  const g = bentGrid(w, h, handles, b);
  const pad = padOf(g, w, h);
  const c = document.createElement('canvas');
  c.width = w + pad.x * 2; c.height = h + pad.top + pad.bottom;
  const ctx = c.getContext('2d')!;
  const src = (i: number, j: number): Pt => ({ x: (i / N) * w, y: (j / N) * h });
  const dst = (i: number, j: number): Pt => ({ x: g[j][i].x + pad.x, y: g[j][i].y + pad.top });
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
export function bentPlacement(a: Pick<TryOnAssetInput, 'scale' | 'dy' | 'aspect'>, w: number, pad: Pad, bentW: number, bentH: number) {
  const unit = a.scale / w;
  return { scale: Math.round(bentW * unit * 10000) / 10000, dy: Math.round((a.dy - pad.top * unit) * 10000) / 10000, aspect: Math.round((bentH / bentW) * 1000) / 1000 };
}
