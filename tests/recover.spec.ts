import { expect, test } from '@playwright/test';
import { TRYON_ON } from './helpers/features.ts';

const FIRST = TRYON_ON ? 'dress-stage' : 'shop-grid';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('ai-intro-seen', '1'));
});

test('a part of the site that fails to load (an old page after an update) reloads once instead of a white screen', async ({ page }) => {
  let blocked = 0;
  // the first request for the product view chunk fails, as an outdated file would
  await page.route(TRYON_ON ? /\/assets\/(Studio|Collections|Signature)-[^/]+\.js$/ : /\/assets\/CheckoutApp-[^/]+\.js$/, (route) => {
    if (blocked++ === 0) return route.fulfill({ status: 404, body: 'gone' });
    return route.continue();
  });
  const loads: string[] = [];
  page.on('load', () => loads.push(page.url()));
  if (TRYON_ON) {
    await page.goto('/?skipintro#/');
    await page.mouse.wheel(0, 300); // the sections below start loading
  } else {
    await page.goto('/?skipintro#/checkout'); // checkout is its own part of the site
  }
  await expect.poll(() => loads.length, { timeout: 15000 }).toBeGreaterThan(1);
  if (TRYON_ON) await expect(page.getByTestId(FIRST)).toBeVisible();
  else await expect(page.getByRole('heading', { name: 'Your bag is empty' })).toBeVisible();
  await expect(page.getByTestId('app-error')).toHaveCount(0);
});

test('once the app runs, the start-up watchdog stands down', async ({ page }) => {
  await page.goto('/?skipintro#/');
  await expect(page.getByTestId(FIRST)).toBeVisible();
  expect(await page.evaluate(() => (window as Window & { __rjReady?: boolean }).__rjReady)).toBe(true);
});
