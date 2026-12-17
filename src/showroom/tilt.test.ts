import { describe, expect, it } from 'vitest';
import { tiltVector } from './tilt';

describe('tilt to look around', () => {
  it('is centred where the phone was first held and limited to half a step each way', () => {
    expect(tiltVector(40, 0, { beta: 40, gamma: 0 })).toEqual({ x: 0, y: 0 });
    expect(tiltVector(40, 11, { beta: 40, gamma: 0 }).x).toBeCloseTo(0.5);
    expect(tiltVector(40, 90, { beta: 40, gamma: 0 }).x).toBe(0.5);
    expect(tiltVector(-50, 0, { beta: 40, gamma: 0 }).y).toBe(-0.5);
  });
  it('follows the screen when the phone is turned sideways', () => {
    const v = tiltVector(51, 0, { beta: 40, gamma: 0 }, 90);
    expect(v.x).toBeCloseTo(0.5);
    expect(v.y).toBeCloseTo(0);
  });
});

import { steady } from './tilt';
describe('steady tilt', () => {
  it('ignores sensor jitter and eases towards real movement', () => {
    const p = { x: 0.1, y: 0 };
    expect(steady(p, { x: 0.105, y: 0.004 })).toBe(p);
    const n = steady(p, { x: 0.3, y: 0 });
    expect(n.x).toBeGreaterThan(0.1);
    expect(n.x).toBeLessThan(0.3);
  });
});
