import { useSyncExternalStore } from 'react';
import { assetsVersion, subscribeAssets, tryOnAssets } from '../tryon/engine/assets';
import type { Product } from '../types';

/**
 * How a piece can be shown on the showroom model:
 * - 'look': a real photo of the model wearing it (Placement Studio look), or
 * - 'tryon': its published try-on image, drawn on the brand model the same way the try-on does,
 *   so a newly added piece can be worn as soon as its try-on image is published.
 */
export type WearMode = 'look' | 'tryon';

export function wearMode(p: Product | null | undefined): WearMode | null {
  if (!p) return null;
  if (p.overlay) return 'look';
  return tryOnAssets().get(p.id)?.length ? 'tryon' : null;
}

/** Re-renders when published try-on images arrive. */
export const useTryOnAssetsVersion = () => useSyncExternalStore(subscribeAssets, assetsVersion);
