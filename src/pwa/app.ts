/**
 * Installable app (PWA). One worker for the whole site (/push-sw.js): quick reopen, an offline page, and push.
 * The install button uses the browser's own install prompt (Android, desktop Chrome/Edge); iPhone and iPad have
 * no prompt, so they get the "Share → Add to Home Screen" steps instead.
 */
import { useSyncExternalStore } from 'react';

interface InstallPrompt extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }

let deferred: InstallPrompt | null = null;
let installed = false;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export const isStandalone = () =>
  typeof window !== 'undefined' && (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);

/** iPhone, iPad (also iPadOS that reports a Mac) and Safari on them. */
export const isAppleMobile = () =>
  typeof navigator !== 'undefined' && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

export type InstallState = 'installed' | 'prompt' | 'ios' | 'none';
function state(): InstallState {
  if (installed || isStandalone()) return 'installed';
  if (deferred) return 'prompt';
  if (isAppleMobile()) return 'ios';
  return 'none';
}
export const useInstallState = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, state, () => 'none' as InstallState);

/** Opens the browser's install dialog. Returns true when the person installed it. */
export async function installApp(): Promise<boolean> {
  if (!deferred) return false;
  const p = deferred;
  deferred = null;
  await p.prompt();
  const { outcome } = await p.userChoice;
  if (outcome === 'accepted') installed = true;
  emit();
  return outcome === 'accepted';
}

export function startApp() {
  if (typeof window === 'undefined') return;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e as InstallPrompt; emit(); });
  window.addEventListener('appinstalled', () => { installed = true; deferred = null; emit(); });
  // the worker: production only, and not under automated browsers unless a test asks for it
  const allowed = import.meta.env.PROD && (!navigator.webdriver || localStorage.getItem('ai-sw-test') === '1');
  if (allowed && 'serviceWorker' in navigator) {
    const go = () => navigator.serviceWorker.register('/push-sw.js', { scope: '/' }).catch(() => {});
    if (document.readyState === 'complete') go(); else window.addEventListener('load', go, { once: true });
  }
}
