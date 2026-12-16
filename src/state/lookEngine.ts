import type { Look, Product, SavedLook, Slot } from '../types';

export type Hand = 'left' | 'right' | 'both';
export const DEFAULT_LOOK: Look = { necklace: 'nk-kamala-pendant', earrings: 'er-kamala-jhumka' };

/**
 * Puts a piece on the model without disturbing other slots.
 * - Bangles go to one wrist (left first) unless `hand` says otherwise.
 * - A set that fills several slots is removed as a whole when one of its slots is replaced,
 *   so the look never shows half a set.
 */
export function applySelection(look: Look, product: Product, hand?: Hand): Look {
  let targets: Slot[] = product.slots;
  if (product.category === 'bangles') {
    if (hand === 'left') targets = ['bangleLeft'];
    else if (hand === 'right') targets = ['bangleRight'];
    else if (hand === 'both') targets = ['bangleLeft', 'bangleRight'];
    else targets = !look.bangleLeft || look.bangleLeft === product.id ? ['bangleLeft'] : !look.bangleRight ? ['bangleRight'] : ['bangleLeft'];
  }
  if (!targets.length) return look;
  const next: Look = { ...look };
  for (const slot of targets) {
    const current = next[slot];
    if (current && current !== product.id) {
      // a set (e.g. necklace + earrings) holds several non-bangle slots: remove it whole
      const held = (Object.keys(next) as Slot[]).filter((k) => next[k] === current && k !== 'bangleLeft' && k !== 'bangleRight');
      if (held.length > 1) removeProductInPlace(next, current);
    }
  }
  for (const slot of targets) next[slot] = product.id;
  return next;
}

function removeProductInPlace(look: Look, productId: string) {
  (Object.keys(look) as Slot[]).forEach((s) => {
    if (look[s] === productId) delete look[s];
  });
}

export function removeProduct(look: Look, productId: string): Look {
  const next = { ...look };
  removeProductInPlace(next, productId);
  return next;
}

export function removeSlot(look: Look, slot: Slot): Look {
  const next = { ...look };
  delete next[slot];
  return next;
}

/** Unique products in a look, in slot order. */
export function lookProductIds(look: Look): string[] {
  return [...new Set(Object.values(look).filter(Boolean) as string[])];
}

export function lookTotal(look: Look, getPrice: (id: string) => number | undefined): number {
  return lookProductIds(look).reduce((t, id) => t + (getPrice(id) ?? 0), 0);
}

const SLOTS: Slot[] = ['necklace', 'earrings', 'bangleLeft', 'bangleRight', 'bracelet', 'ring', 'tikka'];

/** Drops unknown slots and products, for data read back from storage. */
export function sanitizeLook(value: unknown, exists: (id: string) => boolean): Look {
  if (!value || typeof value !== 'object') return {};
  const out: Look = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (SLOTS.includes(k as Slot) && typeof v === 'string' && exists(v)) out[k as Slot] = v;
  }
  return out;
}

export function sanitizeSavedLooks(value: unknown, exists: (id: string) => boolean): SavedLook[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((s) => s && typeof s === 'object' && typeof s.id === 'string')
    .map((s) => ({
      id: String(s.id),
      name: typeof s.name === 'string' && s.name.trim() ? s.name.trim().slice(0, 60) : 'My look',
      look: sanitizeLook(s.look, exists),
      createdAt: typeof s.createdAt === 'number' ? s.createdAt : Date.now(),
    }))
    .filter((s) => Object.keys(s.look).length > 0)
    .slice(0, 30);
}
