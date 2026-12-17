/**
 * Try-on assets. The first ones come from the Placement Studio's transparent cut-outs on the brand model:
 * where each piece sits on her gives its default size and position relative to a face, so the same piece
 * appears at a believable size on any face. Only products with a real cut-out are offered (no stand-ins).
 */
import { preview } from '../../placement/preview';
import type { PreviewLayer } from '../../placement/preview';
import type { FaceAnchors, NeckAnchor } from './anchors';
import type { Frame, TryOnAsset, TryOnSlot } from './scene';

/**
 * The brand model photo measured with the face and pose landmarkers (1122 × 1402 px): face height (forehead to chin),
 * estimated right earlobe and neck hollow. Used to turn her placements into face-relative sizes, and to show
 * her in "Brand model" mode without running any model.
 */
export const BRAND_CALIBRATION = {
  width: 1122, height: 1402,
  faceHeight: 387.5, faceWidth: 329.6,
  rightLobe: { x: 345, y: 375 }, leftLobe: { x: 676, y: 426 },
  chin: { x: 536, y: 590 }, neck: { x: 484, y: 672 },
  roll: 0.154, yaw: 0.59,
};

const SLOT: Partial<Record<PreviewLayer['slot'], TryOnSlot>> = { earrings: 'earrings', necklace: 'necklace', ring: 'ring', bracelet: 'bracelet', bangleLeft: 'bangles', bangleRight: 'bangles' };

/** Image aspect ratios are read from the layer box (the box was drawn to the image's own proportions). */
export function assetFromLayer(productId: string, l: PreviewLayer, c = BRAND_CALIBRATION): TryOnAsset | null {
  const slot = SLOT[l.slot];
  if (!slot) return null;
  const w = l.w * c.width, h = l.h * c.height, cx = (l.x + l.w / 2) * c.width, top = l.y * c.height;
  if (slot === 'earrings') {
    return { productId, slot, src: l.src, aspect: h / w, scale: w / c.faceHeight, dx: (cx - c.rightLobe.x) / c.faceHeight, dy: (top - c.rightLobe.y) / c.faceHeight };
  }
  if (slot === 'necklace') {
    // centred on the neck (her body is turned in the photo; the horizontal offset is hers, not the necklace's)
    return { productId, slot, src: l.src, aspect: h / w, scale: w / c.faceHeight, dx: 0, dy: (top - c.neck.y) / c.faceHeight };
  }
  // rings and bracelets: sized from the hand (finger width / wrist width) and centred on the anchor; the image's
  // up direction follows the finger or forearm. The brand photo's hand is curled, so it pins her pieces exactly
  // (brandFrame) rather than calibrating everyone else's from it.
  const scale = slot === 'ring' ? 1.5 : 1.3;
  return { productId, slot, src: l.src, aspect: h / w, scale, dx: 0, dy: -(h / w) * scale / 2, rot: 0 };
}

/** Every product with a try-on asset, by product id. */
export function tryOnAssets(): Map<string, TryOnAsset[]> {
  const out = new Map<string, TryOnAsset[]>();
  for (const [id, layers] of Object.entries(preview.layers)) {
    const list = layers.map((l) => assetFromLayer(id, l)).filter((a): a is TryOnAsset => !!a);
    if (list.length) out.set(id, list);
  }
  return out;
}

/** Kinds of jewellery that can be tried on. */
export const LIVE_SLOTS: TryOnSlot[] = ['earrings', 'necklace', 'ring', 'bracelet', 'bangles'];

/** The brand model's anchors, fixed: no model needs to run to show her. */
export function brandFrame(scaleX = 1, scaleY = 1): Frame {
  const c = BRAND_CALIBRATION;
  const fh = c.faceHeight * scaleY;
  const face: FaceAnchors = {
    right: { x: c.rightLobe.x * scaleX, y: c.rightLobe.y * scaleY, visibility: 1 },
    // she is turned: her left ear is hidden behind her face
    left: { x: c.leftLobe.x * scaleX, y: c.leftLobe.y * scaleY, visibility: 0 },
    faceWidth: c.faceWidth * scaleX, faceHeight: fh, roll: c.roll, yaw: c.yaw,
    chin: { x: c.chin.x * scaleX, y: c.chin.y * scaleY }, confidence: 1,
  };
  const neck: NeckAnchor = { x: c.neck.x * scaleX, y: c.neck.y * scaleY, angle: 0, shoulderWidth: 546 * scaleX, confidence: 1 };
  // her necklaces, rings and bracelets sit exactly where the Placement Studio put them
  const pinned = new Map<string, { x: number; y: number; w: number }>();
  for (const [id, layers] of Object.entries(preview.layers)) {
    for (const l of layers) {
      const slot = SLOT[l.slot];
      if (!slot || slot === 'earrings') continue;
      pinned.set(`${id}:${slot}`, { x: (l.x + l.w / 2) * c.width * scaleX, y: l.y * c.height * scaleY, w: l.w * c.width * scaleX });
    }
  }
  return { face, neck, hands: [], pinned };
}
