import { canTryOn, openTryOn } from '../tryon/route';
import { productsFor } from '../data/catalog';
import type { CategoryId } from '../types';

export const MIRROR_EVENT = 'rj-magic-mirror';

/** The piece the mirror starts with: the one on the model, else the first try-on piece of the open display. */
export function mirrorPiece(wearId: string | null, category: CategoryId | null): string | null {
  if (wearId && canTryOn(wearId)) return wearId;
  const list = category ? productsFor(category) : [...productsFor('earrings'), ...productsFor('necklaces')];
  return list.find((p) => canTryOn(p.id))?.id ?? null;
}

/**
 * Magic mirror: the arch glints like glass, then the live try-on opens with the front camera
 * (the camera still asks first; nothing is recorded or uploaded).
 */
export function openMirror(productId: string | null, reduced: boolean) {
  window.dispatchEvent(new CustomEvent(MIRROR_EVENT));
  window.setTimeout(() => openTryOn(productId, 'camera'), reduced ? 0 : 750);
}
