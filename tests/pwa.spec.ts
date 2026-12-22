import { expect, test, devices } from '@playwright/test';
import { TRYON_ON, TRYON_OFF_REASON } from './helpers/features.ts';

/** Installable app: manifest and icons, the worker (fast reopen + offline), and the install button. */
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('ai-intro-seen', '1'));
});

test('manifest, icons and head tags make the site installable', async ({ page, request }) => {
  await page.goto('/?skipintro#/');
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', /^\.?\/manifest\.webmanifest$/);
  const res = await request.get('/manifest.webmanifest');
  expect(res.ok()).toBe(true);
  const m = await res.json();
  expect(m).toMatchObject({ name: 'Rajalya Jewel', short_name: 'Rajalya', display: 'standalone', scope: '/' });
  expect(m.start_url.startsWith('/')).toBe(true);
  const sizes = m.icons.map((i: { sizes: string; purpose: string }) => `${i.sizes}:${i.purpose}`);
  expect(sizes).toEqual(expect.arrayContaining(['192x192:any', '512x512:any', '512x512:maskable']));
  for (const i of m.icons) {
    const r = await request.get(i.src);
    expect(r.ok()).toBe(true);
    expect(r.headers()['content-type']).toContain('image/png');
  }
});

test('the admin is its own app: /admin with its own manifest, name and icon; the shop shows no staff link', async ({ page, request }) => {
  // the shop: customer manifest, and no way into the admin from the page
  await page.goto('/?skipintro#/');
  await expect(page.getByTestId('site-footer')).toBeAttached();
  await expect(page.getByRole('link', { name: /staff/i })).toHaveCount(0);
  await expect(page.locator('a[href*="admin"]')).toHaveCount(0);

  // an old /#/admin link moves to /admin and points at the admin manifest
  await page.goto('/#/admin');
  await expect.poll(() => new URL(page.url()).pathname).toBe('/admin');
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/admin.webmanifest');
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute('href', '/icons/rk-admin-apple-touch.png');
  await expect(page.locator('meta[name="apple-mobile-web-app-title"]')).toHaveAttribute('content', 'RK Admin');
  await expect(page).toHaveTitle('Rajalya Jewel Admin');

  const res = await request.get('/admin.webmanifest');
  expect(res.ok()).toBe(true);
  const m = await res.json();
  expect(m).toMatchObject({ id: '/admin', short_name: 'RK Admin', display: 'standalone', scope: '/admin' });
  expect(m.start_url.startsWith('/admin')).toBe(true);
  for (const i of [...m.icons, { src: '/icons/rk-admin-apple-touch.png' }]) {
    const r = await request.get(i.src);
    expect(r.ok()).toBe(true);
    expect(r.headers()['content-type']).toContain('image/png');
  }

  // a shop page opened under /admin (in a new tab) goes back to the shop's address
  await page.goto('about:blank');
  await page.goto('/admin#/checkout');
  await expect.poll(() => new URL(page.url()).pathname).toBe('/');
  await expect(page).toHaveURL(/#\/checkout$/);
});

test('the app worker keeps the site so it opens offline, and never caches other websites', async ({ page, context, viewport }) => {
  test.skip((viewport?.width ?? 1440) < 1000, 'once is enough');
  await page.addInitScript(() => localStorage.setItem('ai-sw-test', '1'));
  await page.goto('/?skipintro#/');
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload(); // now controlled: build files and pictures are kept as they load
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await page.waitForLoadState('networkidle');
  const kept = await page.evaluate(async () => (await caches.keys()).sort());
  expect(kept).toEqual(expect.arrayContaining(['rj-shell-v1', 'rj-static-v2']));
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('banner')).toBeVisible();
  await expect(page.getByRole('link', { name: /Rajalya Jewel/ }).first()).toBeVisible();
  // an address never opened before still opens the app (one page for the whole site)
  await page.goto('/?from=home-screen#/');
  await expect(page.getByRole('banner')).toBeVisible();
  await context.setOffline(false);
  const urls = await page.evaluate(async () => {
    const out: string[] = [];
    for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) out.push(r.url);
    return out;
  });
  expect(urls.every((u) => u.startsWith('http://localhost:4173/'))).toBe(true);
  expect(urls.some((u) => u.includes('/api/'))).toBe(false);
});

test('Android / desktop: the install button opens the browser install dialog and hides once installed', async ({ page }) => {
  await page.goto('/?skipintro#/');
  await expect(page.getByTestId('install-app')).toHaveCount(0);
  await page.evaluate(() => {
    const e = new Event('beforeinstallprompt') as Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
    (window as Window & { promptCalls?: number }).promptCalls = 0;
    e.prompt = async () => { (window as Window & { promptCalls?: number }).promptCalls! += 1; };
    e.userChoice = Promise.resolve({ outcome: 'accepted' });
    window.dispatchEvent(e);
  });
  const btn = page.getByTestId('install-app').last();
  await btn.scrollIntoViewIfNeeded();
  await btn.click();
  expect(await page.evaluate(() => (window as Window & { promptCalls?: number }).promptCalls)).toBe(1);
  await expect(page.getByTestId('install-app')).toHaveCount(0);
});

test.describe('iPhone', () => {
  const { userAgent, viewport, deviceScaleFactor, isMobile, hasTouch } = devices['iPhone 14'];
  test.use({ userAgent, viewport, deviceScaleFactor, isMobile, hasTouch });
  test('shows the Add to Home Screen steps', async ({ page }) => {
    await page.goto('/?skipintro#/');
    const btn = page.getByTestId('install-app').last();
    await btn.scrollIntoViewIfNeeded();
    await btn.click();
    const steps = page.getByTestId('install-steps');
    await expect(steps).toContainText('Add to Home Screen');
    await expect(steps).toContainText('Share');
    // the box is on top of the whole page (not trapped in the menu) and closes
    const box = await steps.boundingBox();
    const vh = page.viewportSize()!.height;
    expect(box!.y + box!.height).toBeGreaterThan(vh * 0.6);
    await page.getByTestId('install-steps-ok').click();
    await expect(steps).toHaveCount(0);
    // also from the menu (the showroom header has one; the product-first shop keeps it in the footer)
    if (!TRYON_ON) return;
    await page.getByRole('button', { name: 'Open menu' }).click();
    await page.getByRole('navigation', { name: 'Mobile' }).getByTestId('install-app').click();
    await expect(steps).toBeVisible();
    await steps.getByRole('button', { name: 'Close' }).click();
    await expect(steps).toHaveCount(0);
  });

  test('the admin installs as RK Admin on iPhone, with its own icon', async ({ page }) => {
    await page.goto('/admin');
    await page.getByLabel('Email').fill('owner@demo.aurum');
    await page.getByLabel('Password').fill('Owner#2026');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/admin.webmanifest');
    await expect(page.locator('meta[name="apple-mobile-web-app-title"]')).toHaveAttribute('content', 'RK Admin');
    await page.getByTestId('install-app').click();
    const steps = page.getByTestId('install-steps');
    await expect(steps).toContainText('Add RK Admin to your Home Screen');
    await expect(steps.locator('img')).toHaveAttribute('src', '/icons/rk-admin-192.png');
  });
});

test.describe('iPhone, Chrome and in-app browsers', () => {
  const { viewport, deviceScaleFactor, isMobile, hasTouch } = devices['iPhone 14'];
  test.use({ viewport, deviceScaleFactor, isMobile, hasTouch });
  test('Chrome on iPhone is told where its Share button is', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport, deviceScaleFactor, isMobile, hasTouch,
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.0.0 Mobile/15E148 Safari/604.1' });
    const page = await ctx.newPage();
    await page.goto('/?skipintro#/');
    const btn = page.getByTestId('install-app').last();
    await btn.scrollIntoViewIfNeeded();
    await btn.click();
    await expect(page.getByTestId('install-steps')).toContainText("Chrome's Share");
    await ctx.close();
  });
  test('inside Instagram the steps first say to open Safari', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport, deviceScaleFactor, isMobile, hasTouch,
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0.0.0' });
    const page = await ctx.newPage();
    await page.goto('/?skipintro#/');
    const btn = page.getByTestId('install-app').last();
    await btn.scrollIntoViewIfNeeded();
    await btn.click();
    await expect(page.getByTestId('install-open-safari')).toContainText('Open in Safari');
    await ctx.close();
  });
});

test('the installed app plays the door opening on every launch, but not on a reload inside the app', async ({ page }) => {
  test.skip(!TRYON_ON, 'the product-first shop has no door intro');
  // the session flag is already set, as when an app is reopened from the Home Screen
  await page.goto('/?source=app');
  await expect(page.getByTestId('intro')).toBeVisible();
  await expect.poll(() => page.url()).not.toContain('source=app');
  await page.reload();
  await expect(page.getByTestId('intro')).toHaveCount(0);
  // a Home Screen shortcut to try-on or a product opens straight there
  await page.goto('/?source=app#/product/er-tara-drops');
  await expect(page.getByTestId('intro')).toHaveCount(0);
});

test('phones: nothing covers the model in the arch; the tools sit under the room', async ({ page, viewport }) => {
  test.skip(!TRYON_ON, TRYON_OFF_REASON);
  test.skip((viewport?.width ?? 1440) >= 900, 'phone layout');
  await page.addInitScript(() => sessionStorage.setItem('ai-showroom-view', 'room'));
  await page.goto('/?skipintro#/');
  const room = page.getByTestId('showroom-stage');
  const mirror = page.getByTestId('magic-mirror').first();
  await expect(mirror).toBeVisible();
  const r = (await room.boundingBox())!;
  const m = (await mirror.boundingBox())!;
  expect(m.y).toBeGreaterThanOrEqual(r.y + r.height - 1);
});
