/**
 * The try-on rendering engine, shared by the brand model, uploaded photos and the live camera.
 * Anchors (from landmarks, or the brand model's fixed calibration) + try-on assets + the shopper's adjustments
 * → a list of draw operations. `layout` is pure (unit-tested); `draw` paints the operations on a canvas.
 */
import type { FaceAnchors, Finger, HandAnchors, NeckAnchor } from './anchors';

export type TryOnSlot = 'earrings' | 'necklace' | 'ring' | 'bracelet' | 'bangles';

export interface TryOnAsset {
  productId: string;
  slot: TryOnSlot;
  /** transparent image (the piece for the person's right ear when earrings; the left is mirrored) */
  src: string;
  /** optional separate image for the left ear */
  srcLeft?: string;
  /** image height / width */
  aspect: number;
  /** width as a share of the face height (earrings, necklaces) or of the hand measure (rings, bracelets) */
  scale: number;
  /** offset of the image's top centre from the anchor, in the same units */
  dx: number;
  dy: number;
  /** extra rotation of the image relative to the finger or arm (radians) */
  rot?: number;
}

export interface Adjust { dx: number; dy: number; scale: number; rotate: number; /** rings: which finger */ finger?: Finger }
export const NO_ADJUST: Adjust = { dx: 0, dy: 0, scale: 1, rotate: 0 };

export interface Frame {
  face: FaceAnchors | null;
  neck: NeckAnchor | null;
  hands: HandAnchors[];
  /** exact placements for particular pieces (the brand model photo): key `${productId}:${slot}` → image top-centre and width */
  pinned?: Map<string, { x: number; y: number; w: number }>;
}

export interface DrawOp {
  productId: string;
  slot: TryOnSlot;
  src: string;
  /** top-centre of the image, pixels */
  x: number;
  y: number;
  w: number;
  h: number;
  /** radians, about the top centre */
  rotation: number;
  opacity: number;
  flipX: boolean;
  z: number;
}

const Z: Record<TryOnSlot, number> = { necklace: 10, bracelet: 20, bangles: 21, ring: 25, earrings: 30 };
/** below this tracking confidence a piece fades out instead of floating in the wrong place */
export const MIN_CONFIDENCE = 0.45;
const fade = (c: number) => Math.max(0, Math.min(1, (c - MIN_CONFIDENCE) / 0.25));

export function layout(items: { asset: TryOnAsset; adjust: Adjust }[], frame: Frame): DrawOp[] {
  const ops: DrawOp[] = [];
  for (const { asset: a, adjust: j } of items) {
    const pin = a.slot !== 'earrings' ? frame.pinned?.get(`${a.productId}:${a.slot}`) : undefined;
    if (pin) {
      const unit = pin.w / a.scale;
      const w = pin.w * j.scale;
      ops.push({ productId: a.productId, slot: a.slot, src: a.src, x: pin.x + j.dx * unit, y: pin.y + j.dy * unit, w, h: w * a.aspect, rotation: j.rotate, opacity: 1, flipX: false, z: Z[a.slot] });
    } else if (a.slot === 'earrings' && frame.face) {
      const f = frame.face;
      const unit = f.faceHeight;
      const w = a.scale * j.scale * unit;
      const base = fade(f.confidence);
      for (const side of ['right', 'left'] as const) {
        const ear = f[side];
        const mirror = side === 'left' ? -1 : 1;
        const opacity = base * ear.visibility;
        if (opacity <= 0.02) continue;
        ops.push({
          productId: a.productId, slot: a.slot, src: side === 'left' && a.srcLeft ? a.srcLeft : a.src,
          // the right ear is on the image's left for a person facing the camera: offsets point outward from the face
          x: ear.x + (a.dx + j.dx) * unit * mirror, y: ear.y + (a.dy + j.dy) * unit,
          w, h: w * a.aspect,
          // earrings hang straight down whatever the head tilt
          rotation: j.rotate * mirror, opacity, flipX: side === 'left' && !a.srcLeft, z: Z.earrings,
        });
      }
    } else if (a.slot === 'necklace' && frame.neck) {
      const n = frame.neck;
      const unit = frame.face ? frame.face.faceHeight : n.shoulderWidth / 1.6;
      const w = a.scale * j.scale * unit;
      const opacity = fade(n.confidence);
      if (opacity <= 0.02) continue;
      const cos = Math.cos(n.angle), sin = Math.sin(n.angle);
      const ox = (a.dx + j.dx) * unit, oy = (a.dy + j.dy) * unit;
      ops.push({ productId: a.productId, slot: a.slot, src: a.src, x: n.x + ox * cos - oy * sin, y: n.y + ox * sin + oy * cos,
        w, h: w * a.aspect, rotation: n.angle + (a.rot ?? 0) + j.rotate, opacity, flipX: false, z: Z.necklace });
    } else if ((a.slot === 'ring' || a.slot === 'bracelet' || a.slot === 'bangles') && frame.hands.length) {
      const hands = a.slot === 'bangles' ? frame.hands : frame.hands.slice(0, 1);
      for (const h of hands) {
        const t = a.slot === 'ring' ? h.rings[j.finger ?? 'ring'] : h.wrist;
        const w = a.scale * j.scale * t.width;
        const cos = Math.cos(t.angle), sin = Math.sin(t.angle);
        const ox = (a.dx + j.dx) * t.width, oy = (a.dy + j.dy) * t.width;
        ops.push({ productId: a.productId, slot: a.slot, src: a.src, x: t.x + ox * cos - oy * sin, y: t.y + ox * sin + oy * cos,
          w, h: w * a.aspect, rotation: t.angle + (a.rot ?? 0) + j.rotate, opacity: 1, flipX: false, z: Z[a.slot] });
      }
    }
  }
  return ops.sort((p, q) => p.z - q.z);
}

/** Paints the operations; the image is centred horizontally on x and hangs from y (rotated about that point). */
export function draw(ctx: CanvasRenderingContext2D, ops: DrawOp[], images: Map<string, HTMLImageElement | ImageBitmap>) {
  for (const o of ops) {
    const img = images.get(o.src);
    if (!img) continue;
    ctx.save();
    ctx.globalAlpha = o.opacity;
    ctx.translate(o.x, o.y);
    ctx.rotate(o.rotation);
    if (o.flipX) ctx.scale(-1, 1);
    ctx.drawImage(img, -o.w / 2, 0, o.w, o.h);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

/** Pixels per adjustment unit for a piece in this frame (so dragging moves it exactly with the finger). */
export function unitFor(a: TryOnAsset, frame: Frame, finger: Finger = 'ring'): number | null {
  const pin = a.slot !== 'earrings' ? frame.pinned?.get(`${a.productId}:${a.slot}`) : undefined;
  if (pin) return pin.w / a.scale;
  if (a.slot === 'earrings') return frame.face?.faceHeight ?? null;
  if (a.slot === 'necklace') return frame.face?.faceHeight ?? (frame.neck ? frame.neck.shoulderWidth / 1.6 : null);
  const h = frame.hands[0];
  if (!h) return null;
  return a.slot === 'ring' ? h.rings[finger].width : h.wrist.width;
}
