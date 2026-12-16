import type { Backend } from './types';

/**
 * The site talks to Supabase when the project's URL and anon (public) key are
 * configured at build time; otherwise it runs on the in-browser demo store.
 * Only the publishable (anon) key ever reaches the browser. The secret /
 * service role key stays in Supabase Edge Functions.
 */
const URL_ = import.meta.env.VITE_SUPABASE_URL as string | undefined;
// the publishable key (sb_publishable_…) or the legacy anon key; both are public by design
const KEY = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY) as string | undefined;

export const backendMode: 'demo' | 'supabase' = URL_ && KEY ? 'supabase' : 'demo';

let instance: Promise<Backend> | null = null;

export function getBackend(): Promise<Backend> {
  if (!instance) {
    instance =
      backendMode === 'supabase'
        ? import('./supabase').then((m) => new m.SupabaseBackend(URL_!, KEY!))
        : import('./demo').then((m) => new m.DemoBackend());
  }
  return instance;
}

export * from './types';
