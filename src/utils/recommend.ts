import type { Look, Product } from '../types';

/**
 * Deterministic recommendation scoring from product metadata (no external services).
 * Higher is a better match. Ties break by id so results never shuffle.
 */
export function matchScore(a: Product, b: Product): number {
  if (a.id === b.id) return -Infinity;
  let s = 0;
  if (a.matching.includes(b.id) || b.matching.includes(a.id)) s += 6;
  if (a.collection === b.collection) s += 3;
  if (a.metal === b.metal) s += 3;
  if (a.stone === b.stone) s += 2;
  if (a.style === b.style) s += 2;
  if (a.occasion === b.occasion) s += 2;
  const ratio = Math.max(a.price, b.price) / Math.min(a.price, b.price);
  if (ratio <= 1.5) s += 1.5;
  else if (ratio <= 3) s += 0.5;
  if (b.stock === 'out_of_stock') s -= 4;
  return s;
}

const rank = (base: Product, pool: Product[], n: number) =>
  pool
    .filter((p) => p.id !== base.id)
    .map((p) => ({ p, s: matchScore(base, p) }))
    .sort((x, y) => y.s - x.s || x.p.id.localeCompare(y.p.id))
    .slice(0, n)
    .map((x) => x.p);

/** Same category, similar design. */
export const similarDesigns = (base: Product, all: Product[], n = 3) => rank(base, all.filter((p) => p.category === base.category), n);

/** Best piece from each other category. */
export function perfectPairings(base: Product, all: Product[], n = 3): Product[] {
  const others = [...new Set(all.map((p) => p.category))].filter((c) => c !== base.category && c !== 'bridal');
  return others
    .map((c) => rank(base, all.filter((p) => p.category === c), 1)[0])
    .filter(Boolean)
    .sort((x, y) => matchScore(base, y) - matchScore(base, x) || x.id.localeCompare(y.id))
    .slice(0, n);
}

/** For each empty slot in the look, the piece that best matches what is already worn. */
export function completeTheLook(look: Look, all: Product[], n = 3): Product[] {
  const worn = [...new Set(Object.values(look).filter(Boolean) as string[])].map((id) => all.find((p) => p.id === id)).filter(Boolean) as Product[];
  if (!worn.length) return all.filter((p) => p.featured).slice(0, n);
  const filled = new Set(Object.keys(look));
  const candidates = all.filter((p) => !worn.includes(p) && p.slots.length && p.slots.every((s) => !filled.has(s) || s.startsWith('bangle')) && p.category !== 'bridal');
  const scored = candidates
    .map((p) => ({ p, s: worn.reduce((t, w) => t + matchScore(w, p), 0) / worn.length }))
    .sort((x, y) => y.s - x.s || x.p.id.localeCompare(y.p.id));
  const out: Product[] = [];
  const seen = new Set<string>();
  for (const { p } of scored) {
    if (seen.has(p.category)) continue;
    seen.add(p.category);
    out.push(p);
    if (out.length === n) break;
  }
  return out;
}

/** Bridal pieces that suit a product. */
export const bridalMatchingSets = (base: Product, all: Product[], n = 3) => rank(base, all.filter((p) => p.category === 'bridal'), n);

/** Based on wishlist and current look. */
export function recommendedForYou(seedIds: string[], all: Product[], n = 4): Product[] {
  const seeds = seedIds.map((id) => all.find((p) => p.id === id)).filter(Boolean) as Product[];
  if (!seeds.length) return all.filter((p) => p.featured).slice(0, n);
  return all
    .filter((p) => !seedIds.includes(p.id))
    .map((p) => ({ p, s: seeds.reduce((t, w) => t + matchScore(w, p), 0) }))
    .sort((x, y) => y.s - x.s || x.p.id.localeCompare(y.p.id))
    .slice(0, n)
    .map((x) => x.p);
}
