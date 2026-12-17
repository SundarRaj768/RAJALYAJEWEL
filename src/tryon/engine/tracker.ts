/**
 * Turns a photo or camera frame into anchors. Models load only when try-on needs them; every frame stays
 * on the device. Live tracking adapts: when a frame takes long, the next frames are skipped so the
 * picture stays smooth on modest phones. Raw landmarks are never stored.
 */
import { earsFromPose, faceAnchors, handAnchors, neckAnchor } from './anchors';
import type { FaceAnchors, FingerAnchor, HandAnchors, NeckAnchor } from './anchors';
import type { HandLandmarker, PoseLandmarker } from '@mediapipe/tasks-vision';
import { OneEuro } from './filters';
import type { Frame, TryOnSlot } from './scene';
import { getTracker } from './vision';
import type { VisionTaskRunner } from './vision';

// pose: shoulders for necklaces, and the real ear points for earrings
const needsPose = (slots: TryOnSlot[]) => slots.includes('necklace') || slots.includes('earrings');
const needsHands = (slots: TryOnSlot[]) => slots.some((s) => s === 'ring' || s === 'bracelet' || s === 'bangles');

export async function detectPhoto(img: HTMLImageElement | HTMLCanvasElement | ImageBitmap, slots: TryOnSlot[]): Promise<Frame> {
  const w = img.width, h = img.height;
  const face = await getTracker('face', 'IMAGE');
  const fr = face.detect(img);
  let fa = fr.faceLandmarks[0] ? faceAnchors(fr.faceLandmarks[0], w, h) : null;
  let neck = null;
  if (needsPose(slots)) {
    const pose = await getTracker('pose', 'IMAGE');
    const p = pose.detect(img).landmarks[0] ?? null;
    if (fa && slots.includes('earrings')) fa = earsFromPose(fa, p, w, h);
    if (slots.includes('necklace')) neck = neckAnchor(fa, p, w, h);
  }
  const hands: HandAnchors[] = [];
  if (needsHands(slots)) {
    const ht = await getTracker('hands', 'IMAGE');
    const r = ht.detect(img);
    r.landmarks.forEach((lm, i) => {
      const a = handAnchors(lm, w, h, (r.handedness[i]?.[0]?.categoryName as HandAnchors['handedness']) ?? 'Unknown');
      if (a) hands.push(a);
    });
  }
  return { face: fa, neck, hands };
}

export interface LoopStats { fps: number; inferenceMs: number; tracked: boolean; hands: number }

/** Live camera tracking with smoothing; call stop() when leaving. */
export class VideoLoop {
  private raf = 0;
  private running = false;
  private last: Frame = { face: null, neck: null, hands: [] };
  private filters = new Map<string, OneEuro>();
  private skip = 0;
  private frames = 0;
  private since = performance.now();
  private lostAt = 0;
  stats: LoopStats = { fps: 0, inferenceMs: 0, tracked: false, hands: 0 };

  private video: HTMLVideoElement;
  private slots: () => TryOnSlot[];
  private onFrame: (f: Frame) => void;
  constructor(video: HTMLVideoElement, slots: () => TryOnSlot[], onFrame: (f: Frame) => void) {
    this.video = video;
    this.slots = slots;
    this.onFrame = onFrame;
  }

  private smooth(key: string, v: number, t: number, conf: number) {
    let f = this.filters.get(key);
    if (!f) this.filters.set(key, (f = new OneEuro(1.0, 0.015)));
    return f.filter(v, t, conf);
  }

  private smoothFace(a: FaceAnchors, t: number): FaceAnchors {
    const c = a.confidence;
    const s = (k: string, v: number) => this.smooth(k, v, t, c);
    return {
      ...a,
      right: { x: s('rx', a.right.x), y: s('ry', a.right.y), visibility: s('rv', a.right.visibility) },
      left: { x: s('lx', a.left.x), y: s('ly', a.left.y), visibility: s('lv', a.left.visibility) },
      faceHeight: s('fh', a.faceHeight), faceWidth: s('fw', a.faceWidth), roll: s('roll', a.roll), yaw: s('yaw', a.yaw),
      chin: { x: s('cx', a.chin.x), y: s('cy', a.chin.y) },
    };
  }

  private smoothNeck(n: NeckAnchor, t: number): NeckAnchor {
    const s = (k: string, v: number) => this.smooth(k, v, t, n.confidence);
    return { ...n, x: s('nx', n.x), y: s('ny', n.y), angle: s('na', n.angle), shoulderWidth: s('nw', n.shoulderWidth) };
  }

  private smoothHand(h: HandAnchors, i: number, t: number): HandAnchors {
    const s = (k: string, v: number) => this.smooth(`h${i}${k}`, v, t, 0.9);
    const f = (a: FingerAnchor, k: string): FingerAnchor => ({ x: s(`${k}x`, a.x), y: s(`${k}y`, a.y), angle: s(`${k}a`, a.angle), width: s(`${k}w`, a.width) });
    return { ...h, wrist: f(h.wrist, 'w'), rings: { index: f(h.rings.index, 'i'), middle: f(h.rings.middle, 'm'), ring: f(h.rings.ring, 'r'), little: f(h.rings.little, 'l') } };
  }

  // models are fetched only when a piece that needs them is chosen (pose for necklaces, hands for rings and bracelets)
  private pose: VisionTaskRunner | null = null;
  private hands: VisionTaskRunner | null = null;
  private loading = new Set<string>();
  private ensure(kind: 'pose' | 'hands') {
    if (this[kind] || this.loading.has(kind)) return;
    this.loading.add(kind);
    (kind === 'pose' ? getTracker('pose', 'VIDEO') : getTracker('hands', 'VIDEO')).then((t: VisionTaskRunner) => { if (this.running) this[kind] = t; }).catch(() => {}).finally(() => this.loading.delete(kind));
  }

  async start() {
    const face = await getTracker('face', 'VIDEO');
    this.running = true;
    let lastVideoTime = -1;
    const tick = () => {
      if (!this.running) return;
      this.raf = requestAnimationFrame(tick);
      if (document.hidden || this.video.readyState < 2 || this.video.currentTime === lastVideoTime) return;
      lastVideoTime = this.video.currentTime;
      // every new video frame is painted; tracking runs on the frames the device has time for
      if (this.skip > 0) { this.skip--; this.onFrame(this.last); return; }
      const slots = this.slots();
      if (needsPose(slots)) this.ensure('pose');
      if (needsHands(slots)) this.ensure('hands');
      const w = this.video.videoWidth, h = this.video.videoHeight;
      const now = performance.now();
      const t0 = now;
      const fr = face.detectForVideo(this.video, now);
      let fa = fr.faceLandmarks[0] ? faceAnchors(fr.faceLandmarks[0], w, h) : null;
      const p = needsPose(slots) && this.pose ? (this.pose as PoseLandmarker).detectForVideo(this.video, now).landmarks[0] ?? null : null;
      if (fa && p && slots.includes('earrings')) fa = earsFromPose(fa, p, w, h);
      if (fa) { fa = this.smoothFace(fa, now); this.lostAt = 0; }
      else if (!this.lostAt) this.lostAt = now;
      let neck: NeckAnchor | null = null;
      if (slots.includes('necklace')) {
        const n = neckAnchor(fa, p, w, h);
        neck = n ? this.smoothNeck(n, now) : null;
      }
      const hs: HandAnchors[] = [];
      if (needsHands(slots) && this.hands) {
        const r = (this.hands as HandLandmarker).detectForVideo(this.video, now);
        r.landmarks.forEach((lm, i) => {
          const a = handAnchors(lm, w, h, (r.handedness[i]?.[0]?.categoryName as HandAnchors['handedness']) ?? 'Unknown');
          if (a) hs.push(this.smoothHand(a, i, now));
        });
      }
      const took = performance.now() - t0;
      // adaptive rate: a slow frame skips the next ones instead of stuttering the video
      this.skip = took > 60 ? 2 : took > 33 ? 1 : 0;
      this.stats.inferenceMs = this.stats.inferenceMs * 0.9 + took * 0.1;
      this.frames++;
      if (now - this.since > 1000) { this.stats.fps = (this.frames * 1000) / (now - this.since); this.frames = 0; this.since = now; }
      this.stats.tracked = !!fa;
      this.stats.hands = hs.length;
      // a brief loss keeps the last position (fading), a longer one hides the jewellery
      this.last = { face: fa ?? (this.lostAt && now - this.lostAt < 250 ? this.last.face : null), neck, hands: hs };
      if (!fa) for (const k of [...this.filters.keys()]) if (!k.startsWith('h') && !k.startsWith('n')) this.filters.delete(k);
      this.onFrame(this.last);
    };
    this.raf = requestAnimationFrame(tick);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.filters.clear();
  }
}

/** Reads a chosen photo: type and size checked, orientation corrected, shrunk on the device. Never uploaded. */
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const PHOTO_MAX_BYTES = 15 * 1024 * 1024;
export async function loadPhoto(file: File, maxSide = 1600): Promise<HTMLCanvasElement> {
  if (!PHOTO_TYPES.includes(file.type)) throw new Error('Please choose a JPEG, PNG or WebP photo.');
  if (file.size > PHOTO_MAX_BYTES) throw new Error('Please choose a photo under 15 MB.');
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('This photo could not be opened. Please try another one.');
  }
  const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return c;
}
