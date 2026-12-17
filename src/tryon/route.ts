/** #/try-on?p=<product>&m=<model|photo|camera>: opens Virtual Try-On over the current page. */
import type { TryOnMode } from './TryOn';
import { tryOnAssets, LIVE_SLOTS } from './engine/assets';

export const isTryOn = () => /^#\/?try-on/.test(window.location.hash);
export function tryOnParams(): { productId: string | null; mode: TryOnMode | undefined } {
  const q = new URLSearchParams(window.location.hash.split('?')[1] ?? '');
  const m = q.get('m');
  return { productId: q.get('p'), mode: m === 'photo' || m === 'camera' || m === 'model' ? m : undefined };
}
let back: string | null = null;
export function openTryOn(productId?: string | null, mode?: TryOnMode) {
  if (!isTryOn()) back = window.location.hash || '#/';
  const q = new URLSearchParams();
  if (productId) q.set('p', productId);
  if (mode) q.set('m', mode);
  window.location.hash = `#/try-on${q.size ? `?${q}` : ''}`;
}
export function closeTryOn() {
  window.location.hash = back && !/^#\/?try-on/.test(back) ? back : '#/';
  back = null;
}
let ready: Set<string> | null = null;
/** True when this piece has a real try-on asset for a category that works now. */
export function canTryOn(productId: string) {
  ready ??= new Set([...tryOnAssets().entries()].filter(([, l]) => l.some((a) => LIVE_SLOTS.includes(a.slot))).map(([id]) => id));
  return ready.has(productId);
}
