import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { defaultLooks, validatePlacements } from './index';
import { lookConfigFor, modelB, pickModel } from './models';

function store(init: Record<string, string> = {}): Storage {
  const m = new Map(Object.entries(init));
  return {
    get length() { return m.size; },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  };
}

describe('two models', () => {
  it('flips the model on every new visit and keeps it for the whole visit', () => {
    const local = store({ 'ai-model-last': 'a' });
    const visit1 = store();
    expect(pickModel(visit1, local)).toBe('b');
    expect(pickModel(visit1, local)).toBe('b'); // reload in the same visit
    const visit2 = store();
    expect(pickModel(visit2, local)).toBe('a');
    expect(pickModel(store(), local)).toBe('b');
  });

  it('starts with the first model, and works without storage', () => {
    const local = store();
    expect(pickModel(store(), local)).toBe('a');
    expect(pickModel(store(), local)).toBe('b');
    expect(pickModel(null, null)).toBe('a');
  });

  it('gives the second model her own photos and positions, and keeps looks she was not photographed in', () => {
    const b = lookConfigFor(defaultLooks, 'b');
    expect(validatePlacements(b)).toEqual([]);
    expect(b.order).toEqual(defaultLooks.order);
    expect(b.looks['maroon-temple'].image).toBe('images/looks/maroon-temple-b.webp');
    expect(b.looks['maroon-temple'].title).toBe(defaultLooks.looks['maroon-temple'].title);
    expect(b.looks['plum-kundan']).toBe(defaultLooks.looks['plum-kundan']);
    expect(lookConfigFor(defaultLooks, 'a')).toBe(defaultLooks);
  });

  it('has every piece of each look in her photo, inside the frame, with real files', () => {
    for (const [id, v] of Object.entries(modelB)) {
      const base = defaultLooks.looks[id];
      expect(base, id).toBeTruthy();
      expect(v.pieces.map((p) => p.productId).sort()).toEqual(base.pieces.map((p) => p.productId).sort());
      for (const p of v.pieces) {
        expect(p.x >= 0 && p.y >= 0 && p.x + p.w <= 1 && p.y + p.h <= 1, `${id} ${p.productId}`).toBe(true);
      }
      for (const f of [v.image, v.medium, v.thumb, v.blur]) expect(existsSync(`public/${f}`), f).toBe(true);
    }
  });
});
