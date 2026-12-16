import type { BagLine, BagLookLine } from '../types';

export type BagAction =
  | { type: 'add'; productId: string; quantity?: number }
  | { type: 'addLook'; name: string; productIds: string[] }
  | { type: 'setQty'; key: string; quantity: number }
  | { type: 'remove'; key: string }
  | { type: 'clear' };

export const isLook = (l: BagLine): l is BagLookLine => l.kind === 'look';
/** Stable key for a bag line: the product id, or the look id. */
export const lineKey = (l: BagLine) => (isLook(l) ? l.id : l.productId);
/** A look's id is its sorted pieces, so the same combination is never added twice. */
export const lookIdFor = (productIds: string[]) => `look:${[...productIds].sort().join('+')}`;

const MAX = 9;

export function bagReducer(state: BagLine[], action: BagAction): BagLine[] {
  switch (action.type) {
    case 'add': {
      const found = state.find((l) => !isLook(l) && l.productId === action.productId);
      const n = Math.max(1, action.quantity ?? 1);
      if (found) return state.map((l) => (l === found ? { ...l, quantity: Math.min(MAX, l.quantity + n) } : l));
      return [...state, { kind: 'item', productId: action.productId, quantity: Math.min(MAX, n) }];
    }
    case 'addLook': {
      const ids = [...new Set(action.productIds)];
      if (!ids.length) return state;
      const id = lookIdFor(ids);
      const found = state.find((l) => isLook(l) && l.id === id);
      if (found) return state.map((l) => (l === found ? { ...l, quantity: Math.min(MAX, l.quantity + 1) } : l));
      return [...state, { kind: 'look', id, name: action.name, productIds: ids, quantity: 1 }];
    }
    case 'setQty':
      if (action.quantity <= 0) return state.filter((l) => lineKey(l) !== action.key);
      return state.map((l) => (lineKey(l) === action.key ? { ...l, quantity: Math.min(MAX, action.quantity) } : l));
    case 'remove':
      return state.filter((l) => lineKey(l) !== action.key);
    case 'clear':
      return [];
  }
}

/** Reads stored lines safely (Phase 1 lines had no `kind`). */
export function sanitizeBag(value: unknown, exists: (id: string) => boolean): BagLine[] {
  if (!Array.isArray(value)) return [];
  const out: BagLine[] = [];
  for (const l of value) {
    if (!l || typeof l !== 'object') continue;
    const q = Math.min(MAX, Math.max(1, Math.floor(Number(l.quantity) || 0)));
    if (l.kind === 'look' && Array.isArray(l.productIds)) {
      const ids = l.productIds.filter((x: unknown) => typeof x === 'string' && exists(x));
      if (ids.length) out.push({ kind: 'look', id: lookIdFor(ids), name: String(l.name || 'My look').slice(0, 60), productIds: ids, quantity: q });
    } else if (typeof l.productId === 'string' && exists(l.productId) && Number(l.quantity) > 0) {
      out.push({ kind: 'item', productId: l.productId, quantity: q });
    }
  }
  return out;
}
