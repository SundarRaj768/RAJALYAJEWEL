import { describe, expect, it } from 'vitest';
import { products } from './catalog';
import { validateProducts } from './validate';
import { defaultLooks, focusFor, validatePlacements } from '../placement';
import { preview, previewLayersFor } from '../placement/preview';
import { getProduct } from './catalog';

describe('product dataset and look photos', () => {
  it('product data is valid and every piece is marked in its look photo', () => {
    expect(validateProducts(products, defaultLooks)).toEqual([]);
    expect(products.length).toBeGreaterThanOrEqual(24);
  });
  it('flags broken products', () => {
    const bad = { ...products[0], id: products[1].id, price: -1, matching: ['nope'] };
    expect(validateProducts([bad, products[1]]).length).toBeGreaterThan(0);
  });
  it('look file is valid and uses normalized coordinates', () => {
    expect(validatePlacements(defaultLooks)).toEqual([]);
    for (const look of Object.values(defaultLooks.looks)) {
      for (const p of look.pieces) {
        expect(p.x + p.w).toBeLessThanOrEqual(1);
        expect(p.y + p.h).toBeLessThanOrEqual(1);
        expect(p.w).toBeGreaterThan(0);
      }
    }
    expect(validatePlacements({ version: 1 })).not.toEqual([]);
  });
  it('every look photo shows at least two real pieces', () => {
    for (const look of Object.values(defaultLooks.looks)) expect(look.pieces.length).toBeGreaterThanOrEqual(2);
  });
  it('the camera zooms closer on small pieces and centres on them', () => {
    const photo = defaultLooks.looks['champagne-diamond'];
    const ring = photo.pieces.find((p) => p.productId === 'rg-tara-solitaire')!;
    const necklace = photo.pieces.find((p) => p.productId === 'nk-tara-riviera')!;
    const r = focusFor(photo, ring), n = focusFor(photo, necklace);
    expect(r.zoom).toBeGreaterThan(n.zoom);
    expect(r.x).toBeCloseTo(ring.x + ring.w / 2);
    // full view: full-length photos stay whole; portraits are scaled so her face is the same size
    expect(focusFor(defaultLooks.looks['emerald-bridal'], null).zoom).toBe(1);
    const faceSize = (id: string) => { const l = defaultLooks.looks[id]; return l.face!.w * focusFor(l, null).zoom; };
    expect(faceSize('ivory-temple')).toBeCloseTo(faceSize('maroon-temple'), 2);
  });
  it('preview model layers point at real products, stay inside the photo and paint in order', () => {
    for (const [id, layers] of Object.entries(preview.layers)) {
      expect(getProduct(id)).toBeTruthy();
      for (const l of layers) {
        expect(l.x).toBeGreaterThanOrEqual(0);
        expect(l.y).toBeGreaterThanOrEqual(0);
        expect(l.x + l.w).toBeLessThanOrEqual(1.001);
        expect(l.y + l.h).toBeLessThanOrEqual(1.001);
      }
    }
    const z = previewLayersFor(['er-mayil-jhumka', 'nk-rani-kundan']).map((l) => l.slot);
    expect(z).toEqual(['necklace', 'earrings']);
  });
});
