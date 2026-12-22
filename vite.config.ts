import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';

/**
 * The admin is its own installable app. iPhone and iPad read the app's name, icon and manifest from the page
 * itself when "Add to Home Screen" is tapped, so /admin gets its own copy of the page (admin.html, which
 * Cloudflare serves at /admin) with the admin's tags already in it. The script tags are untouched, so the
 * security policy's hash of the inline script still matches.
 */
function adminPage(): Plugin {
  // tolerant of how the built page writes its tags (with or without " />")
  const swaps: [RegExp, string][] = [
    [/<link rel="apple-touch-icon" href="[^"]*"\s*\/?>/, '<link rel="apple-touch-icon" href="/icons/rk-admin-apple-touch.png">'],
    [/<link rel="manifest" href="[^"]*"\s*\/?>/, '<link rel="manifest" href="/admin.webmanifest">\n    <meta name="robots" content="noindex, nofollow">'],
    [/<meta name="application-name" content="[^"]*"\s*\/?>/, '<meta name="application-name" content="Rajalya Jewel Admin">'],
    [/<meta name="apple-mobile-web-app-title" content="[^"]*"\s*\/?>/, '<meta name="apple-mobile-web-app-title" content="RK Admin">'],
    [/<meta name="theme-color" content="[^"]*"\s*\/?>/, '<meta name="theme-color" content="#fdf6fa">'],
    [/<title>[^<]*<\/title>/, '<title>Rajalya Jewel Admin</title>'],
  ];
  return {
    name: 'admin-page',
    apply: 'build',
    enforce: 'post',
    generateBundle: { order: 'post', handler(_, bundle) {
      const page = bundle['index.html'];
      if (!page || page.type !== 'asset') return;
      let html = String(page.source);
      for (const [re, to] of swaps) {
        if (!re.test(html)) throw new Error(`admin page: ${re} not found in index.html`);
        html = html.replace(re, to);
      }
      this.emitFile({ type: 'asset', fileName: 'admin.html', source: html });
    } },
  };
}

// Relative base so the build works on any static host or sub-path
// (Cloudflare Pages, GitHub Pages, Netlify, a private preview).
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), adminPage()],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1200,
  },
});
