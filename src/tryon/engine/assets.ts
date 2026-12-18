/**
 * Try-on assets. The first ones come from the Placement Studio's transparent cut-outs on the brand model:
 * where each piece sits on her gives its default size and position relative to a face, so the same piece
 * appears at a believable size on any face. Only products with a real cut-out are offered (no stand-ins).
 */
import { preview } from '../../placement/preview';
import { USE_STANDING, standing } from '../../placement/standing';
import type { PreviewLayer } from '../../placement/preview';
import type { FaceAnchors, NeckAnchor } from './anchors';
import type { Frame, TryOnAsset, TryOnSlot } from './scene';

/**
 * The brand model photo measured with the face and pose landmarkers (1122 × 1402 px): face height (forehead to chin),
 * estimated right earlobe and neck hollow. Used to turn her placements into face-relative sizes, and to show
 * her in "Brand model" mode without running any model.
 */
const CLASSIC = {
  width: 1122, height: 1402,
  faceHeight: 387.5, faceWidth: 329.6,
  rightLobe: { x: 345, y: 375 }, leftLobe: { x: 676, y: 426 },
  chin: { x: 536, y: 590 }, neck: { x: 484, y: 672 },
  roll: 0.154, yaw: 0.59,
};

/** The model the showroom dresses: this visit's standing model on the live site (see placement/standing). */
export const BRAND_CALIBRATION = USE_STANDING ? standing.cal : { ...CLASSIC, leftVisible: 0, neckAngle: 0, shoulderWidth: 546, hand: null };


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

// ---------------------------------------------------------------- assets managed in the admin (Phase 5.3)
export type TryOnEvent = 'open' | 'camera_started' | 'photo_used' | 'tried' | 'added_to_bag' | 'saved_picture' | 'shared' | 'saved_look' | 'not_found';
export interface TryOnAssetInput {
  product_id: string; slot: TryOnSlot; image_url: string; image_left_url: string | null;
  aspect: number; scale: number; dx: number; dy: number; rot: number; status: 'draft' | 'published'; notes: string;
}
export interface TryOnAssetRow extends TryOnAssetInput { id: string; updated_at: string }
export interface TryOnOverview {
  assets: { product_id: string; slot: TryOnSlot; status: 'draft' | 'published' }[];
  usage: { mode: 'model' | 'photo' | 'camera'; event: TryOnEvent; count: number }[];
  by_product: { product_id: string; tried: number | null; added: number | null }[];
}

export const ASSET_LIMITS = { scale: [0.02, 6], offset: [-5, 5], rot: [-3.2, 3.2], aspect: [0.05, 20] } as const;
export function validateTryOnAsset(a: TryOnAssetInput): Record<string, string> {
  const e: Record<string, string> = {};
  // https (Supabase storage) or a bundled image; the demo shop keeps uploads as data URLs in the browser
  const url = /^(https:\/\/|images\/|data:image\/(png|webp);base64,)[^\s<>"]+$/;
  if (!url.test(a.image_url)) e.image_url = 'Upload the transparent image';
  if (a.image_left_url && !url.test(a.image_left_url)) e.image_left_url = 'Upload a valid image';
  const within = (v: number, [lo, hi]: readonly [number, number]) => Number.isFinite(v) && v >= lo && v <= hi;
  if (!within(a.scale, ASSET_LIMITS.scale)) e.scale = 'Size is out of range';
  if (!within(a.dx, ASSET_LIMITS.offset) || !within(a.dy, ASSET_LIMITS.offset)) e.dx = 'Position is out of range';
  if (!within(a.rot, ASSET_LIMITS.rot)) e.rot = 'Rotation is out of range';
  if (!within(a.aspect, ASSET_LIMITS.aspect)) e.aspect = 'The image shape could not be read';
  if (a.notes.length > 300 || /[<>]/.test(a.notes)) e.notes = 'Keep notes under 300 characters, without < or >';
  return e;
}

/** Starting size and position for a new asset of each kind (the shopper can always adjust). */
export function defaultPlacement(slot: TryOnSlot, aspect: number): Pick<TryOnAssetInput, 'scale' | 'dx' | 'dy' | 'rot'> {
  switch (slot) {
    case 'earrings': return { scale: 0.22, dx: -0.03, dy: 0.02, rot: 0 };
    case 'necklace': return { scale: 0.75, dx: 0, dy: -0.2, rot: 0 };
    case 'ring': return { scale: 1.5, dx: 0, dy: -(aspect * 1.5) / 2, rot: 0 };
    default: return { scale: 1.3, dx: 0, dy: -(aspect * 1.3) / 2, rot: 0 };
  }
}

export const rowToAsset = (r: TryOnAssetInput, productId: string): TryOnAsset => ({
  productId, slot: r.slot, src: r.image_url, srcLeft: r.image_left_url ?? undefined, aspect: Number(r.aspect), scale: Number(r.scale), dx: Number(r.dx), dy: Number(r.dy), rot: Number(r.rot),
});

/** Published assets from the admin, by site product id; they replace the brand-photo cut-outs for the same kind. */
let managed: Map<string, TryOnAsset[]> = new Map();
let version = 0;
const listeners = new Set<() => void>();
export function setManagedAssets(rows: { siteId: string; row: TryOnAssetInput }[]) {
  managed = new Map();
  for (const { siteId, row } of rows) managed.set(siteId, [...(managed.get(siteId) ?? []), rowToAsset(row, siteId)]);
  version++;
  listeners.forEach((l) => l());
}
export const subscribeAssets = (l: () => void) => { listeners.add(l); return () => listeners.delete(l); };
export const assetsVersion = () => version;

/** Every product with a try-on asset, by product id. */
export function tryOnAssets(): Map<string, TryOnAsset[]> {
  const out = new Map<string, TryOnAsset[]>();
  for (const [id, layers] of Object.entries(preview.layers)) {
    const list = layers.map((l) => assetFromLayer(id, l)).filter((a): a is TryOnAsset => !!a);
    if (list.length) out.set(id, list);
  }
  for (const [id, list] of managed) {
    const kinds = new Set(list.map((a) => a.slot));
    out.set(id, [...(out.get(id) ?? []).filter((a) => !kinds.has(a.slot)), ...list]);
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
    left: { x: c.leftLobe.x * scaleX, y: c.leftLobe.y * scaleY, visibility: c.leftVisible },
    faceWidth: c.faceWidth * scaleX, faceHeight: fh, roll: c.roll, yaw: c.yaw,
    chin: { x: c.chin.x * scaleX, y: c.chin.y * scaleY }, confidence: 1,
  };
  const neck: NeckAnchor = { x: c.neck.x * scaleX, y: c.neck.y * scaleY, angle: c.neckAngle, shoulderWidth: c.shoulderWidth * scaleX, confidence: 1 };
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

/** The brand model with her measured hand too, for previewing new ring and bracelet assets in the admin. */
export function brandFrameForEditing(scaleX = 1, scaleY = 1): Frame {
  const f = brandFrame(scaleX, scaleY);
  const h = BRAND_CALIBRATION.hand;
  if (h) {
    const at = (r: { x: number; y: number; angle: number; width: number }) => ({ x: r.x * scaleX, y: r.y * scaleY, angle: r.angle, width: r.width * scaleX });
    return {
      face: f.face, neck: f.neck, pinned: undefined,
      hands: [{ handedness: 'Left', wrist: at(h.wrist), rings: { index: at(h.rings.index), middle: at(h.rings.middle), ring: at(h.rings.ring), little: at(h.rings.little) } }],
    };
  }
  const ring = (x: number, y: number) => ({ x: x * scaleX, y: y * scaleY, angle: 1.298, width: 20.9 * scaleX });
  return {
    face: f.face, neck: f.neck, pinned: undefined,
    hands: [{ handedness: 'Left', wrist: { x: 798.6 * scaleX, y: 724.6 * scaleY, angle: -3.403, width: 96.8 * scaleX },
      rings: { index: ring(727.3, 521.8), middle: ring(704.1, 529.3), ring: ring(683.8, 544.7), little: { ...ring(668, 566), width: 17 * scaleX } } }],
  };
}
