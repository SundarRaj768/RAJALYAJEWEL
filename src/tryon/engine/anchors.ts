/**
 * Where jewellery sits, worked out from MediaPipe landmarks (normalised 0..1 image coordinates).
 * Pure functions: no camera, no model — so they are unit-tested with synthetic landmarks.
 *
 * Earlobes are not landmarks: they are estimated from the face outline beside the ears and the jaw below them,
 * and hidden when the head turns away. Positions are a visual preview, never a measurement.
 */
export interface Pt { x: number; y: number; z?: number }

/** Face Landmarker (478-point mesh) indices used here. */
export const FACE = {
  rightCheekEdge: 234, // the person's right side of the face outline, beside the ear (image left for a selfie)
  leftCheekEdge: 454,
  rightJaw: 132,
  leftJaw: 361,
  noseTip: 1,
  chin: 152,
  forehead: 10,
  rightEyeOuter: 33,
  leftEyeOuter: 263,
} as const;

export interface EarAnchor { x: number; y: number; /** 0 hidden … 1 fully visible */ visibility: number }
export interface FaceAnchors {
  /** the person's right and left earlobes, in image pixels */
  right: EarAnchor;
  left: EarAnchor;
  /** distance between the face edges beside the ears, pixels */
  faceWidth: number;
  /** forehead to chin, pixels: hardly changes when the head turns, so jewellery is sized from it */
  faceHeight: number;
  /** head tilt in radians (positive = clockwise in the image) */
  roll: number;
  /** head turn, −1 (turned to the person's right) … +1 (turned to their left) */
  yaw: number;
  chin: Pt;
  /** how sure we are, 0..1 (from the face's size and geometry) */
  confidence: number;
}

const lerp = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

export function faceAnchors(lm: Pt[], width: number, height: number): FaceAnchors | null {
  if (!lm || lm.length < 468) return null;
  const px = (i: number): Pt => ({ x: lm[i].x * width, y: lm[i].y * height, z: (lm[i].z ?? 0) * width });
  const rEdge = px(FACE.rightCheekEdge), lEdge = px(FACE.leftCheekEdge);
  const rJaw = px(FACE.rightJaw), lJaw = px(FACE.leftJaw);
  const nose = px(FACE.noseTip), chin = px(FACE.chin), top = px(FACE.forehead);
  const rEye = px(FACE.rightEyeOuter), lEye = px(FACE.leftEyeOuter);

  const faceWidth = dist(rEdge, lEdge);
  if (faceWidth < 8) return null;
  const roll = Math.atan2(lEye.y - rEye.y, lEye.x - rEye.x);
  // turn: how far the nose sits from the middle of the two face edges, relative to the face width
  const dr = dist(nose, rEdge), dl = dist(nose, lEdge);
  const yaw = Math.max(-1, Math.min(1, (dr - dl) / Math.max(dr + dl, 1) * 2.2));

  // earlobe: a little below the face edge, towards the jaw, and slightly outside the outline
  const outward = (edge: Pt, other: Pt) => {
    const dx = edge.x - other.x, dy = edge.y - other.y;
    const n = Math.hypot(dx, dy) || 1;
    return { x: (dx / n) * faceWidth * 0.08, y: (dy / n) * faceWidth * 0.08 };
  };
  // fitted to the brand model, where the Placement Studio's earrings hang from her real earlobe
  const rBase = lerp(rEdge, rJaw, 0.62), lBase = lerp(lEdge, lJaw, 0.62);
  const ro = outward(rEdge, lEdge), lo = outward(lEdge, rEdge);
  // the ear on the side the head turns away from goes behind the face
  const right: EarAnchor = { x: rBase.x + ro.x, y: rBase.y + ro.y, visibility: clamp01(1 - Math.max(0, -yaw - 0.35) / 0.3) };
  const left: EarAnchor = { x: lBase.x + lo.x, y: lBase.y + lo.y, visibility: clamp01(1 - Math.max(0, yaw - 0.35) / 0.3) };

  // geometry sanity: the face should be taller than it is wide and the chin below the nose
  const faceHeight = dist(top, chin);
  const ratio = faceHeight / faceWidth;
  const confidence = clamp01(Math.min(1, faceWidth / 60) * (ratio > 0.7 && ratio < 2.2 && chin.y > nose.y ? 1 : 0.3));
  return { right, left, faceWidth, faceHeight, roll, yaw, chin, confidence };
}

/** Hand Landmarker (21 points) indices. */
export const HAND = { wrist: 0, indexMcp: 5, middleMcp: 9, ringMcp: 13, ringPip: 14, pinkyMcp: 17, middlePip: 10, indexPip: 6, pinkyPip: 18 } as const;
export type Finger = 'index' | 'middle' | 'ring' | 'little';
const FINGER: Record<Finger, [number, number]> = { index: [5, 6], middle: [9, 10], ring: [13, 14], little: [17, 18] };

export interface FingerAnchor { x: number; y: number; angle: number; width: number }
export interface HandAnchors {
  /** ring position on each finger (between knuckle and middle joint), pixels */
  rings: Record<Finger, FingerAnchor>;
  /** wrist position for bracelets and bangles */
  wrist: { x: number; y: number; angle: number; width: number };
  handedness: 'Left' | 'Right' | 'Unknown';
}

export function handAnchors(lm: Pt[], width: number, height: number, handedness: HandAnchors['handedness'] = 'Unknown'): HandAnchors | null {
  if (!lm || lm.length < 21) return null;
  const px = (i: number): Pt => ({ x: lm[i].x * width, y: lm[i].y * height });
  const knuckleSpan = dist(px(HAND.indexMcp), px(HAND.pinkyMcp));
  if (knuckleSpan < 6) return null;
  const rings = {} as Record<Finger, FingerAnchor>;
  for (const f of Object.keys(FINGER) as Finger[]) {
    const [a, b] = FINGER[f];
    const mcp = px(a), pip = px(b);
    const pt = lerp(mcp, pip, 0.4);
    rings[f] = { x: pt.x, y: pt.y, angle: Math.atan2(pip.y - mcp.y, pip.x - mcp.x) - Math.PI / 2, width: knuckleSpan * (f === 'little' ? 0.22 : 0.27) };
  }
  const wrist = px(HAND.wrist), middle = px(HAND.middleMcp);
  const wristAngle = Math.atan2(middle.y - wrist.y, middle.x - wrist.x) - Math.PI / 2;
  const back = lerp(wrist, middle, -0.12);
  return {
    rings,
    wrist: { x: back.x, y: back.y, angle: wristAngle, width: knuckleSpan * 1.25 },
    handedness,
  };
}

/** Pose Landmarker (33 points) indices. */
export const POSE = { leftShoulder: 11, rightShoulder: 12, mouthLeft: 9, mouthRight: 10 } as const;
export interface NeckAnchor { x: number; y: number; angle: number; shoulderWidth: number; confidence: number }

/**
 * Necklace anchor: the hollow of the neck, between the chin and the line of the shoulders.
 * With shoulders in view (pose) it follows the body; without, it falls back to the face only.
 */
export function neckAnchor(face: FaceAnchors | null, pose: (Pt & { visibility?: number })[] | null, width: number, height: number): NeckAnchor | null {
  if (pose && pose.length >= 13) {
    const ls = pose[POSE.leftShoulder], rs = pose[POSE.rightShoulder];
    const vis = Math.min(ls.visibility ?? 1, rs.visibility ?? 1);
    if (vis > 0.5) {
      const L = { x: ls.x * width, y: ls.y * height }, R = { x: rs.x * width, y: rs.y * height };
      const mid = lerp(L, R, 0.5);
      const shoulderWidth = dist(L, R);
      const top = face ? face.chin : { x: mid.x, y: mid.y - shoulderWidth * 0.45 };
      const hollow = lerp(top, mid, 0.62);
      const angle = Math.atan2(L.y - R.y, L.x - R.x);
      return { x: hollow.x, y: hollow.y, angle: Math.abs(angle) > Math.PI / 2 ? angle - Math.sign(angle) * Math.PI : angle, shoulderWidth, confidence: vis };
    }
  }
  if (!face) return null;
  // face only: shoulders are usually about 2.4 face-widths apart, the neck hollow about 0.75 face-widths below the chin
  return { x: face.chin.x, y: face.chin.y + face.faceWidth * 0.75, angle: face.roll, shoulderWidth: face.faceWidth * 2.4, confidence: face.confidence * 0.6 };
}

/** Pose Landmarker ear points (the person's left and right ear, near the ear opening). */
export const POSE_EAR = { left: 7, right: 8 } as const;

/**
 * Earlobes, refined with the body-pose model's real ear points (A). The face mesh has no ear points, so its
 * earlobe is an estimate from the cheek outline; the pose model sees the ear itself. The lobe sits a little
 * below the ear opening (about 13% of the forehead-to-chin height). The two estimates are blended, and a pose
 * point that disagrees wildly (another person, a bad frame) is ignored.
 */
export function earsFromPose(face: FaceAnchors, pose: (Pt & { visibility?: number })[] | null, width: number, height: number): FaceAnchors {
  if (!pose || pose.length <= POSE_EAR.right) return face;
  const down = { x: -Math.sin(face.roll), y: Math.cos(face.roll) };
  const refine = (ear: EarAnchor, p: Pt & { visibility?: number }): EarAnchor => {
    const vis = p.visibility ?? 1;
    if (vis < 0.5 || ear.visibility < 0.2) return ear;
    const lobe = { x: p.x * width + down.x * face.faceHeight * 0.13, y: p.y * height + down.y * face.faceHeight * 0.13 };
    if (dist(lobe, ear) > face.faceHeight * 0.35) return ear;
    const k = 0.55 * Math.min(1, (vis - 0.5) / 0.3);
    return { ...ear, x: ear.x + (lobe.x - ear.x) * k, y: ear.y + (lobe.y - ear.y) * k };
  };
  return { ...face, right: refine(face.right, pose[POSE_EAR.right]), left: refine(face.left, pose[POSE_EAR.left]) };
}

/**
 * The shopper's own earlobe positions (B): set once by tapping each earlobe, kept only on this device.
 * Offsets are in face units (forehead-to-chin height) and turn with the head, so they hold as the person moves.
 */
export interface EarOffset { dx: number; dy: number }
export interface EarCalibration { right: EarOffset; left: EarOffset }
export const EAR_CAL_LIMIT = 0.4;

const rotate = (v: { x: number; y: number }, a: number) => ({ x: v.x * Math.cos(a) - v.y * Math.sin(a), y: v.x * Math.sin(a) + v.y * Math.cos(a) });

/** Offset for one side from a tapped point (image pixels). Taps far from the face are refused (null). */
export function earOffsetFromTap(face: FaceAnchors, side: 'right' | 'left', tap: Pt): EarOffset | null {
  const ear = face[side];
  const local = rotate({ x: tap.x - ear.x, y: tap.y - ear.y }, -face.roll);
  const dx = local.x / face.faceHeight, dy = local.y / face.faceHeight;
  if (Math.abs(dx) > EAR_CAL_LIMIT || Math.abs(dy) > EAR_CAL_LIMIT) return null;
  return { dx, dy };
}

/** Which ear a tap is meant for: the nearer visible one. */
export function nearerEar(face: FaceAnchors, tap: Pt): 'right' | 'left' {
  const dr = face.right.visibility > 0.2 ? dist(tap, face.right) : Infinity;
  const dl = face.left.visibility > 0.2 ? dist(tap, face.left) : Infinity;
  return dr <= dl ? 'right' : 'left';
}

export function applyEarCalibration(face: FaceAnchors, cal: EarCalibration | null): FaceAnchors {
  if (!cal) return face;
  const move = (ear: EarAnchor, o: EarOffset): EarAnchor => {
    const v = rotate({ x: o.dx * face.faceHeight, y: o.dy * face.faceHeight }, face.roll);
    return { ...ear, x: ear.x + v.x, y: ear.y + v.y };
  };
  return { ...face, right: move(face.right, cal.right), left: move(face.left, cal.left) };
}

export function validEarCalibration(v: unknown): EarCalibration | null {
  const ok = (o: unknown): o is EarOffset => !!o && typeof o === 'object'
    && Number.isFinite((o as EarOffset).dx) && Number.isFinite((o as EarOffset).dy)
    && Math.abs((o as EarOffset).dx) <= EAR_CAL_LIMIT && Math.abs((o as EarOffset).dy) <= EAR_CAL_LIMIT;
  const c = v as EarCalibration;
  return c && ok(c.right) && ok(c.left) ? { right: { dx: c.right.dx, dy: c.right.dy }, left: { dx: c.left.dx, dy: c.left.dy } } : null;
}
