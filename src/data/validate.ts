import type { LookConfig, Product } from '../types';

const SLOTS = ['necklace', 'earrings', 'bangleLeft', 'bangleRight', 'bracelet', 'ring', 'tikka'];
const CATEGORIES = ['necklaces', 'earrings', 'bangles', 'rings', 'bracelets', 'bridal'];

/** Checks the product dataset. Returns human-readable problems (empty when valid). */
export function validateProducts(products: Product[], looks?: LookConfig): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  const skus = new Set<string>();
  for (const p of products) {
    const at = p?.id ?? '(no id)';
    if (!p.id || ids.has(p.id)) errors.push(`${at}: missing or duplicate id`);
    ids.add(p.id);
    if (!p.sku || skus.has(p.sku)) errors.push(`${at}: missing or duplicate sku`);
    skus.add(p.sku);
    if (!p.name) errors.push(`${at}: missing name`);
    if (!CATEGORIES.includes(p.category)) errors.push(`${at}: unknown category ${p.category}`);
    if (!(p.price > 0)) errors.push(`${at}: price must be positive`);
    if (p.originalPrice != null && p.originalPrice <= p.price) errors.push(`${at}: originalPrice must exceed price`);
    if (!Array.isArray(p.images) || !p.images.length) errors.push(`${at}: needs at least one image`);
    if (!Number.isInteger(p.stockQty) || p.stockQty < 0) errors.push(`${at}: stockQty must be a whole number ≥ 0`);
    if (p.stock === 'in_stock' && p.stockQty === 0) errors.push(`${at}: in stock but quantity is 0`);
    if (!Array.isArray(p.slots) || p.slots.some((s) => !SLOTS.includes(s))) errors.push(`${at}: invalid slots`);
    if (!Array.isArray(p.matching)) errors.push(`${at}: matching must be an array`);
    if (looks) {
      const photo = looks.looks[p.look];
      if (!photo) errors.push(`${at}: look photo ${p.look} not found`);
      else if (!photo.pieces.some((x) => x.productId === p.id)) errors.push(`${at}: not marked in its look photo`);
    }
  }
  for (const p of products) for (const m of p.matching ?? []) if (!ids.has(m)) errors.push(`${p.id}: matching id ${m} not found`);
  return errors;
}
