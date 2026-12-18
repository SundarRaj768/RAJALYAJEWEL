import raw from './preview.json';
import { USE_STANDING, standing } from './standing';
import type { Box, Look, LookPhoto } from '../types';

export interface PreviewLayer extends Box {
  slot: 'necklace' | 'earrings' | 'bracelet' | 'ring' | 'bangleLeft' | 'bangleRight' | 'tikka';
  src: string;
  z: number;
  rotation?: number;
  opacity?: number;
  flipX?: boolean;
}

export interface PreviewConfig {
  version: number;
  image: string;
  medium: string;
  thumb: string;
  blur: string;
  width: number;
  height: number;
  layers: Record<string, PreviewLayer[]>;
  boxes: Record<string, Box>;
}

/**
 * "Preview model": one base photo of the model with her own jewellery removed,
 * and real jewellery cut-outs placed on her. The bundled file (built by
 * scripts/build-preview.py) is used until the database publishes a studio
 * model; then the Placement Studio's published placements replace it.
 * A preview, not a photograph of her wearing it.
 */
const classic = raw as PreviewConfig;
/** The standing model of this visit, with no hand-placed layers (pieces go on by her measurements). */
const standingConfig: PreviewConfig = {
  version: 3, image: standing.image, medium: standing.medium, thumb: standing.thumb, blur: standing.blur,
  width: standing.width, height: standing.height, layers: {}, boxes: {},
};
const bundled = USE_STANDING ? standingConfig : classic;
export let preview: PreviewConfig = bundled;
export const PREVIEW_ID = 'preview';

export const hasPreview = (productId: string) => !!preview.layers[productId];

const FACE = { x: 0.52, y: 0.27, w: 0.31 };
function photoOf(p: PreviewConfig, face = FACE): LookPhoto {
  return {
    title: 'Preview model',
    saree: 'Champagne net',
    image: p.image,
    medium: p.medium,
    thumb: p.thumb,
    blur: p.blur,
    width: p.width,
    height: p.height,
    fullLength: false,
    face,
    pieces: Object.entries(p.boxes).map(([productId, b]) => ({ productId, ...b, hotspot: false })),
  };
}

/** The preview base described like a look photo, so the stage and camera treat it the same way. */
export let previewPhoto: LookPhoto = USE_STANDING ? photoOf(bundled, standing.face) : photoOf(bundled);

/** Union of a product's layers: where the camera looks when the piece is selected. */
export function boxOf(layers: PreviewLayer[]): Box {
  const x0 = Math.min(...layers.map((l) => l.x));
  const y0 = Math.min(...layers.map((l) => l.y));
  const x1 = Math.max(...layers.map((l) => l.x + l.w));
  const y1 = Math.max(...layers.map((l) => l.y + l.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export interface StudioPose { image_url: string; medium_url: string | null; thumb_url: string | null; width: number; height: number; face: Box | null }

/**
 * Replaces the preview model with the database's published studio pose and placements.
 * `layers` is keyed by the site's product id. Pass null to go back to the bundled preview.
 */
export function setStudio(pose: StudioPose | null, layers: Record<string, PreviewLayer[]> | null) {
  // the standing models replace the studio pose: its hand-placed layers were drawn on another photo
  if (USE_STANDING) return;
  if (!pose || !layers) {
    preview = bundled;
    previewPhoto = photoOf(bundled);
    return;
  }
  preview = {
    version: 2,
    image: pose.image_url,
    medium: pose.medium_url ?? pose.image_url,
    thumb: pose.thumb_url ?? pose.image_url,
    // the bundled blur only fits the bundled photo
    blur: pose.image_url === bundled.image ? bundled.blur : pose.thumb_url ?? pose.image_url,
    width: pose.width,
    height: pose.height,
    layers,
    boxes: Object.fromEntries(Object.entries(layers).map(([id, ls]) => [id, boxOf(ls)])),
  };
  previewPhoto = photoOf(preview, pose.face ? { x: pose.face.x, y: pose.face.y, w: pose.face.w } : FACE);
}

/** Layers to draw for the visitor's look, in paint order. */
export function previewLayersFor(ids: string[]): (PreviewLayer & { productId: string; key: string })[] {
  return ids
    .flatMap((id) => (preview.layers[id] ?? []).map((l, i) => ({ ...l, productId: id, key: `${id}-${i}` })))
    .sort((a, b) => a.z - b.z);
}

/** Products in a look that the preview model can show. */
export const previewable = (look: Look) => [...new Set(Object.values(look).filter((id): id is string => !!id && hasPreview(id)))];
