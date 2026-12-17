import { describe, expect, it } from 'vitest';
import { faceAnchors, handAnchors, neckAnchor } from './anchors';
import type { Pt } from './anchors';
import { BRAND_CALIBRATION, assetFromLayer, brandFrame, tryOnAssets } from './assets';
import { NO_ADJUST, layout } from './scene';
import { preview } from '../../placement/preview';

/** a synthetic frontal face: 478 points, with the ones the engine reads placed like a real face */
function face(cx = 0.5, cy = 0.4, size = 0.2, turn = 0): Pt[] {
  const lm: Pt[] = Array.from({ length: 478 }, () => ({ x: cx, y: cy }));
  const s = size;
  lm[234] = { x: cx - s * 0.5, y: cy - s * 0.05 };
  lm[454] = { x: cx + s * 0.5, y: cy - s * 0.05 };
  lm[132] = { x: cx - s * 0.46, y: cy + s * 0.2 };
  lm[361] = { x: cx + s * 0.46, y: cy + s * 0.2 };
  lm[1] = { x: cx + turn * s * 0.35, y: cy + s * 0.1 };
  lm[152] = { x: cx, y: cy + s * 0.6 };
  lm[10] = { x: cx, y: cy - s * 0.65 };
  lm[33] = { x: cx - s * 0.3, y: cy - s * 0.15 };
  lm[263] = { x: cx + s * 0.3, y: cy - s * 0.15 };
  return lm;
}

describe('try-on anchors', () => {
  it('finds both earlobes below and outside the face edges, level for a straight head', () => {
    const a = faceAnchors(face(), 1000, 1000)!;
    expect(a.right.x).toBeLessThan(400);
    expect(a.left.x).toBeGreaterThan(600);
    expect(a.right.y).toBeGreaterThan(380);
    expect(Math.abs(a.right.y - a.left.y)).toBeLessThan(1);
    expect(a.roll).toBeCloseTo(0);
    expect(a.right.visibility).toBe(1);
    expect(a.left.visibility).toBe(1);
    expect(a.confidence).toBe(1);
  });
  it('hides the far ear when the head turns', () => {
    const a = faceAnchors(face(0.5, 0.4, 0.2, 0.9), 1000, 1000)!;
    expect(a.yaw).toBeGreaterThan(0.6);
    expect(a.left.visibility).toBeLessThan(0.3);
    expect(a.right.visibility).toBe(1);
  });
  it('is unsure about tiny or broken faces', () => {
    expect(faceAnchors(face(0.5, 0.4, 0.005), 1000, 1000)).toBeNull();
    expect(faceAnchors([], 100, 100)).toBeNull();
  });
  it('places the necklace from the shoulders, or from the face alone', () => {
    const f = faceAnchors(face(), 1000, 1000)!;
    const pose = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 1 }));
    pose[11] = { x: 0.7, y: 0.75, visibility: 0.9 };
    pose[12] = { x: 0.3, y: 0.75, visibility: 0.9 };
    const n = neckAnchor(f, pose, 1000, 1000)!;
    expect(n.y).toBeGreaterThan(f.chin.y);
    expect(n.y).toBeLessThan(750);
    expect(n.shoulderWidth).toBeCloseTo(400);
    const fallback = neckAnchor(f, null, 1000, 1000)!;
    expect(fallback.confidence).toBeLessThan(f.confidence);
  });
  it('puts a ring between the knuckle and the middle joint of the chosen finger', () => {
    const lm = Array.from({ length: 21 }, (_, i) => ({ x: 0.5, y: 0.5 + i * 0.001 }));
    lm[5] = { x: 0.4, y: 0.5 }; lm[17] = { x: 0.6, y: 0.5 }; lm[13] = { x: 0.55, y: 0.5 }; lm[14] = { x: 0.55, y: 0.4 };
    lm[0] = { x: 0.5, y: 0.7 }; lm[9] = { x: 0.5, y: 0.5 };
    const h = handAnchors(lm, 1000, 1000)!;
    expect(h.rings.ring.x).toBeCloseTo(550);
    expect(h.rings.ring.y).toBeCloseTo(460);
    expect(h.wrist.y).toBeGreaterThan(700);
  });
});

describe('try-on assets and layout', () => {
  it('only offers products that have a real cut-out', () => {
    const a = tryOnAssets();
    for (const id of a.keys()) expect(preview.layers[id]).toBeTruthy();
    expect([...a.values()].flat().some((x) => x.slot === 'earrings')).toBe(true);
  });
  it('on the brand model, reproduces the Placement Studio exactly', () => {
    const [id, layers] = Object.entries(preview.layers).find(([, l]) => l[0].slot === 'earrings')!;
    const l = layers[0];
    const asset = assetFromLayer(id, l)!;
    const ops = layout([{ asset, adjust: NO_ADJUST }], brandFrame());
    expect(ops).toHaveLength(1); // her left ear is hidden
    const c = BRAND_CALIBRATION;
    expect(ops[0].x).toBeCloseTo((l.x + l.w / 2) * c.width, 3);
    expect(ops[0].y).toBeCloseTo(l.y * c.height, 3);
    expect(ops[0].w).toBeCloseTo(l.w * c.width, 3);
  });
  it('hangs a matching pair on a frontal face, mirrored, sized from the face', () => {
    const asset = { productId: 'x', slot: 'earrings' as const, src: 'a.webp', aspect: 1.5, scale: 0.2, dx: 0, dy: 0 };
    const f = faceAnchors(face(), 1000, 1000)!;
    const ops = layout([{ asset, adjust: NO_ADJUST }], { face: f, neck: null, hands: [] });
    expect(ops).toHaveLength(2);
    expect(ops.find((o) => o.flipX)).toBeTruthy();
    expect(ops[0].w).toBeCloseTo(0.2 * f.faceHeight);
    const bigger = layout([{ asset, adjust: { dx: 0, dy: 0, scale: 1.5, rotate: 0 } }], { face: f, neck: null, hands: [] });
    expect(bigger[0].w).toBeCloseTo(0.3 * f.faceHeight);
  });
  it('fades jewellery away when tracking is unsure instead of floating it', () => {
    const asset = { productId: 'x', slot: 'earrings' as const, src: 'a.webp', aspect: 1.5, scale: 0.2, dx: 0, dy: 0 };
    const f = { ...faceAnchors(face(), 1000, 1000)!, confidence: 0.3 };
    expect(layout([{ asset, adjust: NO_ADJUST }], { face: f, neck: null, hands: [] })).toEqual([]);
    expect(layout([{ asset, adjust: NO_ADJUST }], { face: null, neck: null, hands: [] })).toEqual([]);
  });

  it('on the brand model, necklaces, rings and bracelets sit exactly where the Placement Studio put them, together', () => {
    const c = BRAND_CALIBRATION;
    const items = (['nk-rani-kundan', 'rg-tara-solitaire', 'bc-tara-tennis', 'er-mayil-jhumka'] as const).map((id) => ({ asset: assetFromLayer(id, preview.layers[id][0])!, adjust: NO_ADJUST }));
    const ops = layout(items, brandFrame());
    expect(ops.map((o) => o.slot)).toEqual(['necklace', 'bracelet', 'ring', 'earrings']); // drawn back to front
    for (const id of ['nk-rani-kundan', 'rg-tara-solitaire', 'bc-tara-tennis']) {
      const l = preview.layers[id][0];
      const o = ops.find((x) => x.productId === id)!;
      expect(o.x).toBeCloseTo((l.x + l.w / 2) * c.width, 3);
      expect(o.y).toBeCloseTo(l.y * c.height, 3);
      expect(o.w).toBeCloseTo(l.w * c.width, 3);
    }
  });
  it('puts a ring on the finger the shopper chooses, centred and turned with the finger', () => {
    const lm = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5 }));
    lm[5] = { x: 0.4, y: 0.5 }; lm[17] = { x: 0.6, y: 0.5 }; lm[13] = { x: 0.55, y: 0.5 }; lm[14] = { x: 0.55, y: 0.4 };
    lm[9] = { x: 0.5, y: 0.5 }; lm[10] = { x: 0.5, y: 0.4 }; lm[0] = { x: 0.5, y: 0.7 };
    const hand = handAnchors(lm, 1000, 1000)!;
    const asset = assetFromLayer('rg-tara-solitaire', preview.layers['rg-tara-solitaire'][0])!;
    const [ring] = layout([{ asset, adjust: { ...NO_ADJUST, finger: 'middle' } }], { face: null, neck: null, hands: [hand] });
    // the image's centre lands on the middle finger
    const cx = ring.x - Math.sin(ring.rotation) * ring.h / 2, cy = ring.y + Math.cos(ring.rotation) * ring.h / 2;
    expect(cx).toBeCloseTo(hand.rings.middle.x, 1);
    expect(cy).toBeCloseTo(hand.rings.middle.y, 1);
    expect(ring.w).toBeCloseTo(asset.scale * hand.rings.middle.width);
  });
});
