/**
 * Free monitoring on the live site, each switched on by a public build setting:
 * - Cloudflare Web Analytics (VITE_CF_BEACON_TOKEN): page views and speed, no cookies, no personal data.
 * - Sentry error alerts (VITE_SENTRY_DSN, free Developer plan): errors only, no session replay, no tracing,
 *   no IP or personal data, and secret order / invoice links removed before anything is sent.
 * Nothing loads in the demo shop or when a setting is missing.
 */
const BEACON = (import.meta.env.VITE_CF_BEACON_TOKEN as string | undefined) || '';
const DSN = (import.meta.env.VITE_SENTRY_DSN as string | undefined) || '';

/** Order and invoice links carry a secret; account pages may carry an email in the query. */
export const scrubUrl = (u: string) =>
  u.replace(/(#\/?(?:order|invoice)\/)[0-9a-f]{48}/gi, '$1[link]').replace(/\?[^#]*/, '').replace(/([?&](?:p|token|email)=)[^&#]*/gi, '$1[x]');

export function startMonitoring() {
  if (typeof window === 'undefined') return;
  if (BEACON && !document.querySelector('script[data-cf-beacon]')) {
    const s = document.createElement('script');
    s.defer = true;
    s.src = 'https://static.cloudflareinsights.com/beacon.min.js';
    s.setAttribute('data-cf-beacon', JSON.stringify({ token: BEACON, spa: true }));
    document.head.appendChild(s);
  }
  if (DSN) {
    // after the page is ready, so monitoring never slows the first view
    const go = () => void import('@sentry/browser').then((Sentry) => {
      Sentry.init({
        dsn: DSN,
        sendDefaultPii: false,
        tracesSampleRate: 0,
        replaysSessionSampleRate: 0,
        replaysOnErrorSampleRate: 0,
        maxBreadcrumbs: 20,
        environment: import.meta.env.MODE,
        ignoreErrors: ['ResizeObserver loop', 'AbortError', 'Non-Error promise rejection captured'],
        denyUrls: [/extensions\//i, /^chrome:\/\//i, /^moz-extension:\/\//i],
        beforeBreadcrumb(b) {
          if (b.category === 'ui.input' || b.category === 'console') return null;
          if (b.data?.url) b.data.url = scrubUrl(String(b.data.url));
          return b;
        },
        beforeSend(e) {
          if (e.request?.url) e.request.url = scrubUrl(e.request.url);
          if (e.request) { delete e.request.cookies; delete e.request.headers; delete e.request.query_string; }
          delete e.user;
          for (const ex of e.exception?.values ?? []) if (ex.value) ex.value = scrubUrl(ex.value).replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, '[email]');
          return e;
        },
      });
    }).catch(() => {});
    if (document.readyState === 'complete') setTimeout(go, 2000);
    else window.addEventListener('load', () => setTimeout(go, 2000), { once: true });
  }
}
