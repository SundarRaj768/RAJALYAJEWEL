/**
 * Tilt to look around (phones): the device's orientation moves the showroom's layers a little, like looking
 * into a real room. Nothing leaves the device. iPhone and iPad ask for permission once, on a tap.
 */
type DOE = typeof DeviceOrientationEvent & { requestPermission?: () => Promise<'granted' | 'denied'> };

export const tiltAvailable = () => typeof window !== 'undefined' && 'DeviceOrientationEvent' in window;
export const tiltNeedsPermission = () => tiltAvailable() && typeof (window.DeviceOrientationEvent as DOE).requestPermission === 'function';

export async function askTilt(): Promise<boolean> {
  if (!tiltAvailable()) return false;
  const req = (window.DeviceOrientationEvent as DOE).requestPermission;
  if (!req) return true;
  try { return (await req.call(window.DeviceOrientationEvent)) === 'granted'; } catch { return false; }
}

const clamp = (v: number) => Math.max(-0.5, Math.min(0.5, v));

/** Normalised look direction (−0.5…0.5) from orientation angles, relative to how the phone was first held. */
export function tiltVector(beta: number, gamma: number, base: { beta: number; gamma: number }, screenAngle = 0): { x: number; y: number } {
  let x = (gamma - base.gamma) / 22, y = (beta - base.beta) / 22;
  if (screenAngle === 90) [x, y] = [y, -x];
  else if (screenAngle === 270 || screenAngle === -90) [x, y] = [-y, x];
  else if (screenAngle === 180) [x, y] = [-x, -y];
  return { x: clamp(x), y: clamp(y) };
}

/** Steadies a noisy sensor: eases towards the reading and ignores tiny changes, so the room never shimmers. */
export function steady(prev: { x: number; y: number }, next: { x: number; y: number }, ease = 0.12, dead = 0.015) {
  const dx = next.x - prev.x, dy = next.y - prev.y;
  if (Math.abs(dx) < dead && Math.abs(dy) < dead) return prev;
  return { x: prev.x + dx * ease, y: prev.y + dy * ease };
}

/**
 * Listens to orientation; returns a stop function. Readings are smoothed and applied at most once per screen
 * frame; the neutral position drifts slowly towards how the phone is held now.
 */
export function watchTilt(on: (v: { x: number; y: number }) => void): () => void {
  let base: { beta: number; gamma: number } | null = null;
  let target = { x: 0, y: 0 }, shown = { x: 0, y: 0 };
  let raf = 0;
  const frame = () => {
    raf = 0;
    const next = steady(shown, target);
    if (next === shown) return;
    shown = next;
    on({ x: Math.round(shown.x * 1000) / 1000, y: Math.round(shown.y * 1000) / 1000 });
    raf = requestAnimationFrame(frame);
  };
  const handler = (e: DeviceOrientationEvent) => {
    if (e.beta == null || e.gamma == null) return;
    if (!base) base = { beta: e.beta, gamma: e.gamma };
    base = { beta: base.beta + (e.beta - base.beta) * 0.005, gamma: base.gamma + (e.gamma - base.gamma) * 0.005 };
    const angle = (screen.orientation?.angle ?? (window as Window & { orientation?: number }).orientation ?? 0) as number;
    target = tiltVector(e.beta, e.gamma, base, angle);
    if (!raf) raf = requestAnimationFrame(frame);
  };
  window.addEventListener('deviceorientation', handler);
  return () => { window.removeEventListener('deviceorientation', handler); if (raf) cancelAnimationFrame(raf); };
}
