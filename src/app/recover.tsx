import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';

/*
  Keeps a blank white page from ever being the end of a visit.
  The usual cause is a page opened before an update: its old code asks for a
  part of the site that the update replaced, the request fails, and nothing renders.
  A fresh load fixes that, so we reload once by ourselves. Anything else shows a
  short message with a reload button instead of an empty screen.
*/

const KEY = 'ai-recover-at';
const GAP = 60_000; // at most one automatic reload a minute, so it can never loop

/** A part of the site (a code chunk) could not be fetched: a fresh load fixes it. */
export function isChunkError(e: unknown) {
  const m = String((e as { message?: string })?.message ?? e ?? '');
  return /dynamically imported module|Importing a module script failed|error loading dynamically imported|ChunkLoadError|Loading chunk|Failed to fetch module|MIME type/i.test(m);
}

/** Reloads the page once; returns false when it already did so a moment ago. */
export function reloadOnce(): boolean {
  try {
    const s = window.sessionStorage;
    const last = Number(s.getItem(KEY) ?? 0);
    if (Date.now() - last < GAP) return false;
    s.setItem(KEY, String(Date.now()));
  } catch {
    return false;
  }
  window.location.reload();
  return true;
}

/** Listens for failed code chunks anywhere on the page. */
export function watchForStaleCode() {
  window.addEventListener('vite:preloadError', (e) => {
    if (reloadOnce()) e.preventDefault();
  });
  window.addEventListener('unhandledrejection', (e) => {
    if (isChunkError(e.reason)) reloadOnce();
  });
}

/** Last line of defence around the whole app. */
export class AppErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error('[app] render failed', error, info.componentStack);
    if (isChunkError(error) && reloadOnce()) return;
    document.getElementById('splash')?.remove();
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main role="alert" data-testid="app-error" style={{ minHeight: '100svh', display: 'grid', placeItems: 'center', padding: 24, textAlign: 'center', background: 'var(--t-page, #fff5f8)', color: 'var(--t-ink, #3b2230)' }}>
        <div>
          <p style={{ font: "500 32px/1.1 'Cormorant Garamond', Georgia, serif", margin: 0 }}>Something didn’t load</p>
          <p style={{ margin: '12px 0 20px', fontSize: 15, opacity: 0.75 }}>Please reload to open the showroom again.</p>
          <button type="button" onClick={() => window.location.reload()}
            style={{ minHeight: 44, padding: '0 24px', borderRadius: 999, border: 0, background: 'var(--t-accent, #c9a45c)', color: '#fff', fontSize: 15, fontWeight: 600 }}>
            Reload
          </button>
        </div>
      </main>
    );
  }
}
