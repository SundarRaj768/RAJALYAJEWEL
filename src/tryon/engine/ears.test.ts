import { describe, expect, it } from 'vitest';
import { applyEarCalibration, earOffsetFromTap, earsFromPose, faceAnchors, nearerEar, validEarCalibration } from './anchors';
import type { Pt } from './anchors';

function face(cx = 0.5, cy = 0.4, size = 0.2, tilt = 0): Pt[] {
  const lm: Pt[] = Array.from({ length: 478 }, () => ({ x: cx, y: cy }));
  const s = size;
  const r = (x: number, y: number): Pt => ({ x: cx + x * Math.cos(tilt) - y * Math.sin(tilt), y: cy + x * Math.sin(tilt) + y * Math.cos(tilt) });
  lm[234] = r(-s * 0.5, -s * 0.05); lm[454] = r(s * 0.5, -s * 0.05);
  lm[132] = r(-s * 0.46, s * 0.2); lm[361] = r(s * 0.46, s * 0.2);
  lm[1] = r(0, s * 0.1); lm[152] = r(0, s * 0.6); lm[10] = r(0, -s * 0.65);
  lm[33] = r(-s * 0.3, -s * 0.15); lm[263] = r(s * 0.3, -s * 0.15);
  return lm;
}
const pose = (right: Pt, left: Pt, vis = 0.95) => {
  const p = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.9 }));
  p[8] = { ...right, visibility: vis };
  p[7] = { ...left, visibility: vis };
  return p;
};

describe('earlobes from the pose model (A)', () => {
  const f = faceAnchors(face(), 1000, 1000)!;
  it('moves each earlobe towards the lobe below the pose ear point', () => {
    // pose ears a little outside and above the mesh estimate
    const out = earsFromPose(f, pose({ x: (f.right.x - 20) / 1000, y: (f.right.y - 50) / 1000 }, { x: (f.left.x + 20) / 1000, y: (f.left.y - 50) / 1000 }), 1000, 1000);
    expect(out.right.x).toBeLessThan(f.right.x);
    expect(out.left.x).toBeGreaterThan(f.left.x);
    // the lobe is below the ear opening, so the blend lands between
    expect(Math.abs(out.right.y - f.right.y)).toBeLessThan(50);
  });
  it('ignores unsure or far-away pose ears', () => {
    expect(earsFromPose(f, pose({ x: 0.1, y: 0.1 }, { x: 0.9, y: 0.1 }), 1000, 1000).right).toEqual(f.right);
    expect(earsFromPose(f, pose({ x: f.right.x / 1000, y: f.right.y / 1000 }, { x: f.left.x / 1000, y: f.left.y / 1000 }, 0.3), 1000, 1000)).toEqual(f);
    expect(earsFromPose(f, null, 1000, 1000)).toBe(f);
  });
});

describe('ear calibration by tapping (B)', () => {
  it('stores the tap as an offset in face units and puts the earlobe there', () => {
    const f = faceAnchors(face(), 1000, 1000)!;
    const tap = { x: f.right.x - 15, y: f.right.y + 25 };
    expect(nearerEar(f, tap)).toBe('right');
    const o = earOffsetFromTap(f, 'right', tap)!;
    const cal = { right: o, left: { dx: 0, dy: 0 } };
    const out = applyEarCalibration(f, cal);
    expect(out.right.x).toBeCloseTo(tap.x);
    expect(out.right.y).toBeCloseTo(tap.y);
    expect(out.left).toEqual(f.left);
  });
  it('follows the face when it moves, grows and tilts', () => {
    const f = faceAnchors(face(), 1000, 1000)!;
    const o = earOffsetFromTap(f, 'left', { x: f.left.x, y: f.left.y + 20 })!;
    const g = faceAnchors(face(0.4, 0.45, 0.3, 0.2), 1000, 1000)!;
    const out = applyEarCalibration(g, { right: { dx: 0, dy: 0 }, left: o });
    const moved = Math.hypot(out.left.x - g.left.x, out.left.y - g.left.y);
    expect(moved).toBeCloseTo(20 * (g.faceHeight / f.faceHeight), 0);
    // tilted head: the offset turns with it
    expect(out.left.x).toBeLessThan(g.left.x);
  });
  it('refuses taps away from the ear and bad saved values', () => {
    const f = faceAnchors(face(), 1000, 1000)!;
    expect(earOffsetFromTap(f, 'right', { x: 900, y: 900 })).toBeNull();
    expect(validEarCalibration({ right: { dx: 9, dy: 0 }, left: { dx: 0, dy: 0 } })).toBeNull();
    expect(validEarCalibration('x')).toBeNull();
    expect(validEarCalibration({ right: { dx: 0.1, dy: -0.05 }, left: { dx: 0, dy: 0.02 } })).toEqual({ right: { dx: 0.1, dy: -0.05 }, left: { dx: 0, dy: 0.02 } });
  });
});
