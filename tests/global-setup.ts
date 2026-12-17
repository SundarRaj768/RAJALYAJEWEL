import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';

/** A fake camera for the live try-on test: the brand model photo as a looping video (needs ffmpeg; skipped without). */
export default function globalSetup() {
  const out = 'tests/fixtures/face.y4m';
  if (existsSync(out)) return;
  mkdirSync('tests/fixtures', { recursive: true });
  try {
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', 'public/images/looks/champagne-diamond.webp', '-vf', 'scale=640:800,format=yuv420p', '-frames:v', '1', out]);
  } catch {
    /* no ffmpeg: the camera test skips itself */
  }
}
