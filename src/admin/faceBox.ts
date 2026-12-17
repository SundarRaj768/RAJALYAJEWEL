/**
 * Finds the face in a model photo, in the browser, when the owner adds a pose: the website then frames the
 * photo around the face on every screen (the showroom arch, Build Your Look). Only the box is kept
 * (centre and size, 0–1); no landmarks, and nothing is sent anywhere.
 */
export interface FaceBox { x: number; y: number; w: number; h: number }

const r4 = (v: number) => Math.round(v * 10000) / 10000;

/** Box around face points (normalised 0..1), or null when there are too few points or it is implausible. */
export function boxFromPoints(pts: { x: number; y: number }[]): FaceBox | null {
  if (pts.length < 10) return null;
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const x0 = Math.max(0, Math.min(...xs)), x1 = Math.min(1, Math.max(...xs));
  const y0 = Math.max(0, Math.min(...ys)), y1 = Math.min(1, Math.max(...ys));
  const w = x1 - x0, h = y1 - y0;
  if (w < 0.02 || h < 0.02 || w > 0.95 || h > 0.95) return null;
  return { x: r4((x0 + x1) / 2), y: r4((y0 + y1) / 2), w: r4(w), h: r4(h) };
}

export const validFaceBox = (f: unknown): f is FaceBox => {
  const b = f as FaceBox;
  return !!b && [b.x, b.y, b.w].every((v) => typeof v === 'number' && v >= 0 && v <= 1) && (b.h === undefined || (typeof b.h === 'number' && b.h >= 0 && b.h <= 1));
};

export async function detectFaceBox(url: string): Promise<FaceBox | null> {
  const { aiSupported, getTracker } = await import('../tryon/engine/vision');
  if (!aiSupported()) return null;
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = url;
  await img.decode();
  const face = await getTracker('face', 'IMAGE');
  const lm = face.detect(img).faceLandmarks[0];
  return lm ? boxFromPoints(lm) : null;
}
