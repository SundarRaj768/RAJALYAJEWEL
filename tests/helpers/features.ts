import { readFileSync } from 'node:fs';

/** Whether model try-on is switched on in the app (src/config/features.ts). Its tests run only then. */
export const TRYON_ON = /export const TRYON\s*=\s*true/.test(readFileSync('src/config/features.ts', 'utf8'));
export const TRYON_OFF_REASON = 'Model try-on is switched off (src/config/features.ts)';
