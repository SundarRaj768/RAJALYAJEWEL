import { describe, expect, it } from 'vitest';
import { getProduct, products } from '../data/catalog';
import { completeTheLook, matchScore, perfectPairings, similarDesigns } from './recommend';
import type { Product } from '../types';

const p = (id: string) => getProduct(id) as Product;

describe('recommendations', () => {
  it('scores designed sets above unrelated pieces', () => {
    expect(matchScore(p('nk-rani-kundan'), p('er-rani-kundan'))).toBeGreaterThan(matchScore(p('nk-rani-kundan'), p('er-tara-drops')));
  });
  it('is deterministic and excludes the product itself', () => {
    const a = perfectPairings(p('nk-gajalakshmi'), products).map((x) => x.id);
    const b = perfectPairings(p('nk-gajalakshmi'), products).map((x) => x.id);
    expect(a).toEqual(b);
    expect(a).not.toContain('nk-gajalakshmi');
    expect(new Set(a.map((id) => getProduct(id)!.category)).size).toBe(a.length);
  });
  it('similar designs stay in the category', () => {
    expect(similarDesigns(p('rg-sona-twin'), products).every((x) => x.category === 'rings')).toBe(true);
  });
  it('complete the look only suggests free slots', () => {
    const recs = completeTheLook({ necklace: 'nk-rani-kundan', earrings: 'er-mayil-jhumka' }, products);
    expect(recs.length).toBeGreaterThan(0);
    expect(recs.some((r) => r.slots.includes('necklace') || r.slots.includes('earrings'))).toBe(false);
  });
});
