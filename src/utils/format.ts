import { brand } from '../config/brand';

const inr = new Intl.NumberFormat(brand.currency.locale, {
  style: 'currency',
  currency: brand.currency.code,
  maximumFractionDigits: 0,
});

export const formatPrice = (value: number) => inr.format(value);

/** Resolves a public asset path against the configured base URL. */
/** Resolves a public asset path against the configured base URL; full https:// URLs (e.g. Supabase Storage) pass through. */
export const asset = (path: string) => (/^(https:\/\/|data:image\/|blob:)/.test(path) ? path : `${import.meta.env.BASE_URL}${path.replace(/^\//, '')}`);

export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export function safeStorage(kind: 'local' | 'session') {
  try {
    const s = kind === 'local' ? window.localStorage : window.sessionStorage;
    const k = '__probe__';
    s.setItem(k, '1');
    s.removeItem(k);
    return s;
  } catch {
    return null;
  }
}
