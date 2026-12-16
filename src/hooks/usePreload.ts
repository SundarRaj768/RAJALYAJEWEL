import { useEffect } from 'react';
import { asset } from '../utils/format';

const done = new Set<string>();

/** Warms the browser cache for images the visitor is likely to need next. */
export function usePreload(paths: (string | null | undefined)[]) {
  const key = paths.filter(Boolean).join('|');
  useEffect(() => {
    const t = window.setTimeout(() => {
      key.split('|').filter(Boolean).forEach((p) => {
        if (done.has(p)) return;
        done.add(p);
        const img = new Image();
        img.decoding = 'async';
        img.src = asset(p);
      });
    }, 150);
    return () => window.clearTimeout(t);
  }, [key]);
}
