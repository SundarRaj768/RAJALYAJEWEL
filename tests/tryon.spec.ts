import { existsSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { TRYON_ON, TRYON_OFF_REASON } from './helpers/features.ts';

test.skip(!TRYON_ON, TRYON_OFF_REASON);

/**
 * Phase 5.1: Virtual Try-On for earrings on the brand model, an uploaded photo (real face model running in the
 * browser) and the live camera (a fake camera playing the brand photo). Nothing is uploaded: the test fails if any
 * request carries an image or goes anywhere but this site.
 */
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('__fresh')) { localStorage.clear(); sessionStorage.setItem('__fresh', '1'); }
    sessionStorage.setItem('ai-intro-seen', '1');
  });
});

function watchUploads(page: import('@playwright/test').Page) {
  const bad: string[] = [];
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (u.hostname !== 'localhost') bad.push(r.url());
    if (r.method() !== 'GET' && /image|octet|multipart/.test(r.headers()['content-type'] ?? '')) bad.push(`${r.method()} ${r.url()}`);
  });
  return bad;
}

test('brand model: open from the product page, wear a pair, adjust, undo and add to bag', async ({ page }) => {
  const bad = watchUploads(page);
  await page.goto('/?skipintro#/product/er-kamala-jhumka');
  await page.getByTestId('product-detail').getByTestId('try-on-er-kamala-jhumka').click();
  const t = page.getByTestId('try-on');
  await expect(t).toBeVisible();
  await expect(page.getByTestId('try-on-canvas')).toHaveAttribute('aria-label', /Kamala/);
  await expect(page.getByTestId('try-on-canvas')).toHaveAttribute('data-tracked', 'brand');
  // only pieces with real cut-outs are offered
  const offered = await page.getByTestId('try-on-products').getByRole('button').count();
  expect(offered).toBeGreaterThanOrEqual(5);
  await page.getByRole('button', { name: 'Larger' }).click();
  await page.getByRole('button', { name: 'Move up' }).click();
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.getByRole('button', { name: 'Redo' }).click();
  await page.getByRole('button', { name: 'Reset placement' }).click();
  // one pair at a time: choosing another pair replaces the first
  await page.getByTestId('try-er-tara-drops').click();
  await expect(page.getByTestId('try-on-canvas')).toHaveAttribute('aria-label', /Tara/);
  await expect(page.getByTestId('try-on-canvas')).not.toHaveAttribute('aria-label', /Kamala/);
  const add = page.getByTestId('try-on-add').or(page.getByTestId('try-on-selected').getByRole('button', { name: /to bag/ }));
  await add.first().click();
  await page.getByRole('button', { name: 'Close try-on' }).click();
  await expect(t).toHaveCount(0);
  await expect(page.locator('[data-testid="bag-count"], [aria-label*="bag" i]').first()).toBeVisible();
  expect(bad).toEqual([]);
});

test('several kinds at once on the brand model: earrings, necklace, ring and bracelet, one of each', async ({ page }) => {
  await page.goto('/?skipintro#/try-on?p=er-mayil-jhumka');
  await page.getByTestId('slot-necklace').click();
  await page.getByTestId('try-nk-rani-kundan').click();
  await page.getByTestId('slot-ring').click();
  await page.getByTestId('try-rg-tara-solitaire').click();
  await expect(page.getByTestId('finger')).toBeVisible();
  await page.getByTestId('slot-bracelet').click();
  await page.getByTestId('try-bc-tara-tennis').click();
  const canvas = page.getByTestId('try-on-canvas');
  for (const n of ['Mayil', 'Rani', 'Tara Diamond Ring', 'Tennis']) await expect(canvas).toHaveAttribute('aria-label', new RegExp(n));
  // a second necklace replaces the first; the earrings stay
  await page.getByTestId('slot-necklace').click();
  await page.getByTestId('try-nk-tara-riviera').click();
  await expect(canvas).not.toHaveAttribute('aria-label', /Rani/);
  await expect(canvas).toHaveAttribute('aria-label', /Mayil/);
});

test('a piece without a try-on asset says so and stays buyable', async ({ page }) => {
  await page.goto('/?skipintro#/try-on?p=rg-navaratna');
  await expect(page.getByTestId('try-on-notice')).toContainText('not ready for virtual try-on');
});

test('your photo: the face is found on this device and the earrings are placed', async ({ page, viewport }) => {
  test.skip((viewport?.width ?? 1440) < 1000, 'model loading once is enough');
  test.setTimeout(120_000);
  const bad = watchUploads(page);
  await page.goto('/?skipintro#/try-on?p=er-kamala-jhumka');
  await page.getByTestId('try-on-file').setInputFiles('public/images/looks/champagne-diamond.webp');
  await expect(page.getByTestId('try-on-canvas')).toHaveAttribute('data-tracked', 'face', { timeout: 90_000 });
  await expect(page.getByTestId('try-on-notice')).toHaveCount(0);
  // adding a necklace and a ring looks at the same photo again for the neck and the hand
  await page.getByTestId('slot-necklace').click();
  await page.getByTestId('try-nk-rani-kundan').click();
  await page.getByTestId('slot-ring').click();
  await page.getByTestId('try-rg-tara-solitaire').click();
  await expect(page.getByTestId('try-on-canvas')).toHaveAttribute('data-neck', 'yes', { timeout: 90_000 });
  await expect(page.getByTestId('try-on-canvas')).toHaveAttribute('data-hands', '1', { timeout: 90_000 });
  // a file that is not a photo is refused before anything happens
  await page.getByTestId('try-on-file').setInputFiles({ name: 'x.gif', mimeType: 'image/gif', buffer: Buffer.from('GIF89a') });
  await expect(page.getByTestId('try-on-notice')).toContainText('JPEG, PNG or WebP');
  expect(bad).toEqual([]);
});

test('live camera: asks first, shows the camera is on, tracks, and turns off on close', async ({ page, viewport }) => {
  test.skip((viewport?.width ?? 1440) < 1000, 'model loading once is enough');
  test.skip(!existsSync('tests/fixtures/face.y4m'), 'needs ffmpeg for the fake camera');
  test.setTimeout(120_000);
  const bad = watchUploads(page);
  await page.goto('/?skipintro#/try-on?p=er-kamala-jhumka');
  await page.getByTestId('mode-camera').click();
  await expect(page.getByTestId('camera-notice')).toContainText('Nothing is recorded');
  await page.getByTestId('camera-allow').click();
  await expect(page.getByTestId('camera-live')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('try-on-canvas')).toHaveAttribute('data-tracked', 'live-face', { timeout: 90_000 });
  const tracksBefore = await page.evaluate(() => (document.querySelector('video') as HTMLVideoElement).srcObject !== null);
  expect(tracksBefore).toBe(true);
  await page.getByRole('button', { name: 'Close try-on' }).click();
  await expect(page.getByTestId('try-on')).toHaveCount(0);
  expect(await page.locator('video').count()).toBe(0);
  expect(bad).toEqual([]);
});

test('your photo: tap each earlobe once and the earrings follow your ears, saved on this device only', async ({ page, viewport }) => {
  test.skip((viewport?.width ?? 1440) < 1000, 'model loading once is enough');
  test.setTimeout(120_000);
  const bad = watchUploads(page);
  await page.goto('/?skipintro#/try-on?p=er-kamala-jhumka');
  await page.getByTestId('try-on-file').setInputFiles('public/images/looks/champagne-diamond.webp');
  const canvas = page.getByTestId('try-on-canvas');
  await expect(canvas).toHaveAttribute('data-tracked', 'face', { timeout: 90_000 });
  const before = (await canvas.getAttribute('data-ears'))!.split(',').map(Number);
  // picture pixels → screen points (the canvas is letterboxed)
  const box = (await canvas.boundingBox())!;
  const size = await canvas.evaluate((c: HTMLCanvasElement) => [c.width, c.height]);
  const k = Math.min(box.width / size[0], box.height / size[1]);
  const at = (x: number, y: number) => ({ x: box.x + (box.width - size[0] * k) / 2 + x * k, y: box.y + (box.height - size[1] * k) / 2 + y * k });
  await page.getByRole('button', { name: 'Fit earrings to my ears' }).click();
  await expect(page.getByTestId('ear-fit')).toBeVisible();
  const shift = 30; // picture pixels lower than the estimate
  const r = at(before[0], before[1] + shift);
  await page.mouse.click(r.x, r.y);
  await expect(page.getByTestId('ear-fit')).toContainText('Now the other ear');
  const l = at(before[2], before[3] + shift);
  await page.mouse.click(l.x, l.y);
  await expect(page.getByTestId('ear-fit')).toHaveCount(0);
  await expect(page.getByTestId('try-on-notice')).toContainText('Saved only on this device');
  const after = (await canvas.getAttribute('data-ears'))!.split(',').map(Number);
  expect(Math.abs(after[1] - before[1] - shift)).toBeLessThan(3);
  expect(Math.abs(after[3] - before[3] - shift)).toBeLessThan(3);
  expect(await page.evaluate(() => !!localStorage.getItem('ai-tryon-ears-v1'))).toBe(true);
  // reset brings back the automatic position
  await page.getByRole('button', { name: 'Fit earrings to my ears' }).click();
  await page.getByTestId('ear-fit-reset').click();
  await expect(canvas).toHaveAttribute('data-ears', before.join(','));
  expect(await page.evaluate(() => localStorage.getItem('ai-tryon-ears-v1'))).toBeNull();
  expect(bad).toEqual([]);
});
