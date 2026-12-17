/** #/try-on?p=<product>&m=<model|photo|camera>: opens Virtual Try-On over the current page. */
import type { TryOnMode } from './TryOn';
import { LIVE_SLOTS, assetsVersion, setManagedAssets, tryOnAssets } from './engine/assets';
import type { TryOnEvent } from './engine/assets';
import { getBackend } from '../api';
import { idsReady, siteIdOf, uuidOf } from '../data/live';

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
let ready: { v: number; ids: Set<string> } | null = null;
/** True when this piece has a real try-on asset for a category that works now. */
export function canTryOn(productId: string) {
  if (!ready || ready.v !== assetsVersion()) {
    ready = { v: assetsVersion(), ids: new Set([...tryOnAssets().entries()].filter(([, l]) => l.some((a) => LIVE_SLOTS.includes(a.slot))).map(([id]) => id)) };
  }
  return ready.ids.has(productId);
}

let loaded = false;
/** Fetches the try-on images published in the admin (one small query); the bundled ones work meanwhile. */
export function preloadTryOnAssets() {
  if (loaded) return;
  loaded = true;
  void Promise.all([getBackend(), idsReady]).then(async ([b]) => {
    const rows = await b.listTryOnAssets();
    setManagedAssets(rows.map((row) => ({ siteId: siteIdOf(row.product_id) ?? row.product_id, row })));
  }).catch(() => { loaded = false; });
}

/** Anonymous daily counters (no person, device, photo or IP is stored); skipped when the browser asks not to be tracked. */
export function countTryOn(event: TryOnEvent, mode: TryOnMode, productId?: string | null) {
  if (typeof navigator !== 'undefined' && navigator.doNotTrack === '1') return;
  void getBackend().then((b) => b.countTryOn(event, mode, productId ? uuidOf(productId) ?? null : null)).catch(() => {});
}
