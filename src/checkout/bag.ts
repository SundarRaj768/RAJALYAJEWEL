/** The bag as stored in this browser, and how it is sent for pricing (ids and quantities only). */
import { getProduct } from '../data/catalog';
import { uuidOf } from '../data/live';
import type { CartItemIn } from '../domain/checkout';
import { isLook, sanitizeBag } from '../state/bagReducer';
import type { BagLine } from '../types';
import { safeStorage } from '../utils/format';

export const BAG_KEY = 'ai-bag-v1';

export function readBag(): BagLine[] {
  try {
    const raw = safeStorage('local')?.getItem(BAG_KEY);
    return sanitizeBag(raw ? JSON.parse(raw) : [], (id) => !!getProduct(id));
  } catch {
    return [];
  }
}
export function writeBag(lines: BagLine[]) {
  try {
    safeStorage('local')?.setItem(BAG_KEY, JSON.stringify(lines));
  } catch {
    /* storage blocked: the bag just won't persist */
  }
}

/** Looks are opened into their pieces; the database prices every piece itself. */
export function cartItems(lines: BagLine[], seen = true): CartItemIn[] {
  const out: CartItemIn[] = [];
  for (const l of lines) {
    for (const siteId of isLook(l) ? l.productIds : [l.productId]) {
      const p = getProduct(siteId);
      out.push({ product_id: uuidOf(siteId) ?? siteId, quantity: l.quantity, seen_price_minor: seen && p ? Math.round(p.price * 100) : null });
    }
  }
  return out;
}

/** Changes one piece's quantity everywhere in the bag (alone or inside looks). */
export function setPieceQuantity(lines: BagLine[], siteId: string, quantity: number): BagLine[] {
  const out: BagLine[] = [];
  for (const l of lines) {
    if (isLook(l)) {
      if (!l.productIds.includes(siteId)) out.push(l);
      else if (quantity <= 0) {
        const rest = l.productIds.filter((x) => x !== siteId);
        if (rest.length) out.push({ ...l, productIds: rest, id: `look:${[...rest].sort().join('+')}` });
      } else out.push({ ...l, quantity: Math.min(l.quantity, quantity) });
    } else if (l.productId === siteId) {
      if (quantity > 0) out.push({ ...l, quantity });
    } else out.push(l);
  }
  return out;
}
