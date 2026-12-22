/**
 * The admin is its own installable app: it lives at /admin with its own manifest, name and icon, so the
 * owner's phone gets a separate "RK Admin" app next to (or without) the customer shop app.
 * The page is the same; this only points the browser at the admin's manifest and icons.
 */
const ADMIN_PATH = '/admin';

const setLink = (rel: string, href: string) => {
  let el = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
  if (!el) { el = document.createElement('link'); el.rel = rel; document.head.appendChild(el); }
  if (el.getAttribute('href') !== href) el.href = href;
};
const setMeta = (name: string, content: string) => {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[name="${name}"]`);
  if (!el) { el = document.createElement('meta'); el.name = name; document.head.appendChild(el); }
  el.content = content;
};

/** Opened at /#/admin: move to /admin (same page, no reload) so the admin app's scope and manifest apply. */
export function moveToAdminPath() {
  const { pathname, search, hash } = window.location;
  if (pathname === '/' || pathname === '/index.html') window.history.replaceState(window.history.state, '', `${ADMIN_PATH}${search}${hash}`);
}

/** The head tags for installing the admin app (Chrome/Edge read the manifest; iPhone uses the title and touch icon). */
export function applyAdminAppHead() {
  setLink('manifest', '/admin.webmanifest');
  setLink('apple-touch-icon', '/icons/rk-admin-apple-touch.png');
  setMeta('apple-mobile-web-app-title', 'RK Admin');
  setMeta('application-name', 'Rajalya Jewel Admin');
  setMeta('theme-color', '#fdf6fa');
  setMeta('robots', 'noindex, nofollow');
  document.title = 'Rajalya Jewel Admin';
}
