import { describe, expect, it } from 'vitest';
import { boxFromPoints, validFaceBox } from './faceBox';

describe('face box for model photos', () => {
  it('is the centre and size of the face points', () => {
    const pts = Array.from({ length: 20 }, (_, i) => ({ x: 0.4 + (i % 5) * 0.05, y: 0.2 + Math.floor(i / 5) * 0.05 }));
    expect(boxFromPoints(pts)).toEqual({ x: 0.5, y: 0.275, w: 0.2, h: 0.15 });
  });
  it('refuses too few points or a box that cannot be a face', () => {
    expect(boxFromPoints([{ x: 0.5, y: 0.5 }])).toBeNull();
    expect(boxFromPoints(Array.from({ length: 20 }, () => ({ x: 0.5, y: 0.5 })))).toBeNull();
  });
  it('checks saved boxes', () => {
    expect(validFaceBox({ x: 0.52, y: 0.27, w: 0.31 })).toBe(true);
    expect(validFaceBox({ x: 2, y: 0.27, w: 0.31 })).toBe(false);
    expect(validFaceBox({ x: '0.5', y: 0.27, w: 0.31 })).toBe(false);
  });
});
