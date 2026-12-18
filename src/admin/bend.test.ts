import { describe, expect, it } from 'vitest';
import { isBent, mlsRigid } from './bend';

// a necklace's dots: two ends, two points down each side, the pendant
const P = [{ x: 10, y: 0 }, { x: 90, y: 0 }, { x: 25, y: 30 }, { x: 38, y: 52 }, { x: 75, y: 30 }, { x: 62, y: 52 }, { x: 50, y: 85 }];

describe('shaping a necklace by its dots', () => {
  it('leaves the chain alone until a dot is pulled', () => {
    for (const v of [{ x: 0, y: 0 }, { x: 50, y: 50 }, { x: 99, y: 99 }]) {
      const out = mlsRigid(v, P, P);
      expect(out.x).toBeCloseTo(v.x, 6);
      expect(out.y).toBeCloseTo(v.y, 6);
    }
    expect(isBent([])).toBe(false);
    expect(isBent([{ x: 0, y: 0.2 }])).toBe(false);
    expect(isBent([{ x: 0, y: -12 }])).toBe(true);
  });

  it('moves a pulled dot exactly where it is pulled, keeps the other dots where they are, and the pendant hardly moves', () => {
    const Q = P.map((p, i) => (i === 0 ? { x: p.x + 6, y: p.y - 20 } : p));
    expect(mlsRigid(P[0], P, Q)).toEqual(Q[0]);
    for (const i of [1, 4, 5, 6]) expect(mlsRigid(P[i], P, Q)).toEqual(P[i]);
    const pendant = mlsRigid({ x: 50, y: 95 }, P, Q);
    expect(Math.hypot(pendant.x - 50, pendant.y - 95)).toBeLessThan(2);
    // a point on the pulled side, near the end, follows it most of the way
    const near = mlsRigid({ x: 14, y: 6 }, P, Q);
    expect(near.y).toBeLessThan(6 - 10);
  });

  it('bends without collapsing: a short piece of chain is never squashed to nothing', () => {
    const Q = P.map((p, i) => (i === 0 ? { x: p.x + 15, y: p.y - 15 } : p));
    const a = mlsRigid({ x: 15, y: 10 }, P, Q), b = mlsRigid({ x: 18, y: 14 }, P, Q);
    expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeGreaterThan(5 * 0.75);
    expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeLessThan(5 * 1.6);
  });
});
