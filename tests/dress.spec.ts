import { expect, test } from '@playwright/test';
import { TRYON_ON, TRYON_OFF_REASON } from './helpers/features.ts';

test.skip(!TRYON_ON, TRYON_OFF_REASON);

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('ai-intro-seen', '1'));
});

const layer = (page: import('@playwright/test').Page, id: string) => page.locator(`[data-testid="dress-layer"][data-product="${id}"]`);

test('first screen: tap a piece in the tray and it flies onto the model; tap again to take it off', async ({ page }) => {
  await page.goto('/?skipintro#/');
  await expect(page.getByTestId('dress-stage')).toBeVisible();
  await expect(page.getByTestId('dress-frame')).toBeVisible();
  await page.getByTestId('dress-clear').click();
  await expect(page.locator('[data-testid="dress-layer"]')).toHaveCount(0);

  const necklace = page.getByTestId('tray-nk-lakshmi-emerald');
  await necklace.click();
  await expect(necklace).toHaveAttribute('aria-pressed', 'true');
  await expect(layer(page, 'nk-lakshmi-emerald')).toBeVisible();
  await expect(page.getByTestId('dress-current')).toContainText('Lakshmi Emerald Temple Necklace');

  // earrings join her; another necklace replaces the first
  await page.getByTestId('tray-er-tara-drops').scrollIntoViewIfNeeded();
  await page.getByTestId('tray-er-tara-drops').click();
  await page.getByTestId('tray-nk-tara-riviera').click();
  await expect(layer(page, 'er-tara-drops')).toBeVisible();
  await expect(layer(page, 'nk-tara-riviera')).toBeVisible();
  await expect(layer(page, 'nk-lakshmi-emerald')).toHaveCount(0);

  await page.getByTestId('tray-er-tara-drops').scrollIntoViewIfNeeded();
  await page.getByTestId('tray-er-tara-drops').click();
  await expect(layer(page, 'er-tara-drops')).toHaveCount(0);

  // the look goes into the bag in one tap
  await page.getByTestId('dress-add-look').click();
});

test('rings on the left, chains on the right, the rest on the counters; a piece she cannot wear yet opens its details', async ({ page }) => {
  await page.goto('/?skipintro#/');
  await expect(page.getByTestId('vitrine-rings').getByTestId('tray-rg-tara-solitaire')).toBeVisible();
  await expect(page.getByTestId('vitrine-necklaces').getByTestId('tray-nk-lakshmi-emerald')).toBeVisible();
  await expect(page.getByTestId('counter-left').getByTestId('tray-er-tara-drops')).toHaveCount(1);
  await expect(page.getByTestId('counter-right').getByTestId('tray-bc-tara-tennis')).toHaveCount(1);
  // the rings are left of her and the chains right of her
  const ring = (await page.getByTestId('vitrine-rings').boundingBox())!;
  const chain = (await page.getByTestId('vitrine-necklaces').boundingBox())!;
  const her = (await page.getByTestId('dress-frame').boundingBox())!;
  expect(ring.x).toBeLessThan(her.x + her.width / 2);
  expect(chain.x).toBeGreaterThan(her.x);

  // a piece she cannot wear yet opens its details; there is no separate photo view
  const bangles = page.getByTestId('counter-right').getByTestId('tray-bg-navaratna');
  await expect(bangles).toHaveAttribute('data-wear', 'details');
  await bangles.scrollIntoViewIfNeeded();
  await bangles.click();
  await expect(page.getByRole('heading', { name: /Navaratna/ }).first()).toBeVisible();
  await expect(page.getByTestId('dress-photo')).toHaveCount(0);
});

test('the tray lists the shop\'s own products, and the room is one tap away', async ({ page }) => {
  await page.goto('/?skipintro#/');
  await page.waitForFunction(() => !!localStorage.getItem('ai-demo-db-v1'));
  // as if the owner renamed a piece in the admin
  await page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('ai-demo-db-v1')!);
    db.products.find((x: { legacy_id: string }) => x.legacy_id === 'nk-tara-riviera').name = 'Owner Uploaded Riviera';
    localStorage.setItem('ai-demo-db-v1', JSON.stringify(db));
    localStorage.removeItem('ai-catalogue-v2');
  });
  await page.reload();
  await expect(page.getByTestId('tray-nk-tara-riviera')).toContainText('Owner Uploaded Riviera');

  await page.getByTestId('view-room').click();
  await expect(page.getByTestId('dress-stage')).toHaveCount(0);
  await page.getByTestId('view-dress').first().click();
  await expect(page.getByTestId('dress-stage')).toBeVisible();
});

test('the glass-cards look is the only one, and an old ?showroom= link changes nothing', async ({ page }) => {
  await page.goto('/?skipintro&showroom=2#/');
  await expect(page.getByTestId('dress-stage')).toHaveAttribute('data-style', 'cards');
  await expect(page.getByTestId('style-picker')).toHaveCount(0);
});

test('a shop with no pieces yet: empty displays, a short note, and nothing drawn on her', async ({ page }) => {
  await page.goto('/?skipintro#/');
  await page.waitForFunction(() => !!localStorage.getItem('ai-demo-db-v1'));
  await page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('ai-demo-db-v1')!);
    for (const p of db.products) p.deleted_at = new Date().toISOString();
    localStorage.setItem('ai-demo-db-v1', JSON.stringify(db));
    localStorage.removeItem('ai-catalogue-v2');
  });
  await page.reload();
  await expect(page.getByTestId('dress-empty')).toBeVisible({ timeout: 10000 });
  await expect(page.locator('[data-testid^="tray-"]')).toHaveCount(0);
  await expect(page.locator('[data-testid="dress-layer"]')).toHaveCount(0);
});

test('"Seven rooms of the atelier": choosing a room lights its display and puts its first piece on her', async ({ page }) => {
  await page.goto('/?skipintro#/');
  await page.getByTestId('dress-clear').click();
  await page.mouse.wheel(0, 60); // the sections below load on first interaction
  const room = page.getByRole('button', { name: 'View Earrings in the showroom' });
  await room.scrollIntoViewIfNeeded();
  await room.click();
  await expect(page.getByTestId('counter-left')).toHaveAttribute('data-glow', 'true');
  await expect(page.locator('[data-testid="dress-layer"][data-product^="er-"]')).toHaveCount(1);
  // the showroom is back on screen
  await expect(page.getByTestId('dress-frame')).toBeInViewport();

  await page.getByRole('button', { name: 'View Necklaces in the showroom' }).scrollIntoViewIfNeeded();
  await page.getByRole('button', { name: 'View Necklaces in the showroom' }).click();
  await expect(page.getByTestId('vitrine-necklaces')).toHaveAttribute('data-glow', 'true');
  await expect(page.locator('[data-testid="dress-layer"][data-product^="nk-"]')).toHaveCount(1);
});

test('bangles go on her as soon as their try-on image is published', async ({ page }) => {
  await page.goto('/?skipintro#/');
  await page.waitForFunction(() => !!localStorage.getItem('ai-demo-db-v1'));
  await expect(page.getByTestId('tray-bg-kanaka-stack')).toHaveAttribute('data-wear', 'details');
  // as if the owner published a transparent bangle photo in Try-On Assets
  await page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('ai-demo-db-v1')!);
    const p = db.products.find((x: { legacy_id: string }) => x.legacy_id === 'bg-kanaka-stack');
    db.tryonAssets = [...(db.tryonAssets ?? []), { id: 'test-bangles', product_id: p.id, slot: 'bangles', image_url: 'images/preview/p9_bc.webp', image_left_url: null,
      aspect: 0.53, scale: 1.2, dx: 0, dy: -0.25, rot: 0, status: 'published', notes: '', updated_at: new Date().toISOString() }];
    localStorage.setItem('ai-demo-db-v1', JSON.stringify(db));
  });
  await page.reload();
  const bangles = page.getByTestId('tray-bg-kanaka-stack');
  await expect(bangles).toHaveAttribute('data-wear', 'on-model');
  await page.getByTestId('dress-clear').click();
  await bangles.scrollIntoViewIfNeeded();
  await bangles.click();
  await expect(page.locator('[data-testid="dress-layer"][data-product="bg-kanaka-stack"]')).toBeVisible();
});

test('she opens dressed: one piece of each kind on a first visit; "Clear" stays clear for the visit', async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('__t')) { sessionStorage.setItem('__t', '1'); localStorage.setItem('ai-look-v1', JSON.stringify({ state: { look: {} }, version: 1 })); }
  });
  await page.goto('/?skipintro#/');
  await expect(page.locator('[data-testid="dress-layer"][data-product^="nk-"]')).toHaveCount(1);
  await expect(page.locator('[data-testid="dress-layer"][data-product^="er-"]')).toHaveCount(1);
  await expect(page.locator('[data-testid="dress-layer"][data-product^="rg-"]')).toHaveCount(1);
  await page.getByTestId('dress-clear').click();
  await page.reload();
  await expect(page.getByTestId('dress-frame')).toBeVisible();
  await expect(page.locator('[data-testid="dress-layer"]')).toHaveCount(0);
});

test('a try-on image published for a piece works even when the saved catalogue was older (or empty)', async ({ page }) => {
  await page.goto('/?skipintro#/');
  await page.waitForFunction(() => !!localStorage.getItem('ai-demo-db-v1') && !!localStorage.getItem('ai-catalogue-v2'));
  await page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('ai-demo-db-v1')!);
    const p = db.products.find((x: { legacy_id: string }) => x.legacy_id === 'bg-kanaka-stack');
    db.tryonAssets = [{ id: 'late', product_id: p.id, slot: 'bangles', image_url: 'images/preview/p9_bc.webp', image_left_url: null, aspect: 0.53, scale: 1.2, dx: 0, dy: -0.25, rot: 0, status: 'published', notes: '', updated_at: new Date().toISOString() }];
    localStorage.setItem('ai-demo-db-v1', JSON.stringify(db));
    // the saved copy of the catalogue is from before the shop had pieces
    const c = JSON.parse(localStorage.getItem('ai-catalogue-v2')!);
    c.products = [];
    localStorage.setItem('ai-catalogue-v2', JSON.stringify(c));
  });
  await page.reload();
  await expect(page.getByTestId('tray-bg-kanaka-stack')).toHaveAttribute('data-wear', 'on-model');
});
