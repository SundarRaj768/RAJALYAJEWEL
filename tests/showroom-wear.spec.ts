import { expect, test } from '@playwright/test';
import { TRYON_ON, TRYON_OFF_REASON } from './helpers/features.ts';

test.skip(!TRYON_ON, TRYON_OFF_REASON);

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { sessionStorage.setItem('ai-intro-seen', '1'); sessionStorage.setItem('ai-showroom-view', 'room'); });
});

test('tap a piece in an open vitrine and the arch model wears it', async ({ page, viewport }) => {
  test.skip((viewport?.width ?? 1440) < 900, 'desktop showroom');
  await page.goto('/?skipintro#/');
  await page.getByRole('button', { name: 'Necklaces', exact: true }).first().click();
  await expect(page.getByTestId('tap-to-wear-hint')).toBeVisible();
  await page.getByTestId('wear-piece-nk-lakshmi-emerald').click();
  await expect(page.getByTestId('model-figure')).toHaveAttribute('data-wearing', 'nk-lakshmi-emerald');
  await expect(page.getByRole('heading', { name: 'Lakshmi Emerald Temple Necklace' })).toBeVisible();
});

test('a new piece without a model photo is worn from its try-on image', async ({ page, viewport }) => {
  test.skip((viewport?.width ?? 1440) < 900, 'desktop showroom');
  await page.goto('/?skipintro#/');
  await page.waitForFunction(() => !!localStorage.getItem('ai-demo-db-v1'));
  // as if the owner added this necklace without a model photo, but published its try-on image
  await page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('ai-demo-db-v1')!);
    const p = db.products.find((x: { legacy_id: string }) => x.legacy_id === 'nk-rani-kundan');
    p.model_look = null; p.model_box = null;
    localStorage.setItem('ai-demo-db-v1', JSON.stringify(db));
    localStorage.removeItem('ai-catalogue-v2');
  });
  await page.reload();
  await page.getByRole('button', { name: 'Necklaces', exact: true }).first().click();
  // the panel offers it on the model, and the arch draws her wearing it
  const list = page.locator('[data-testid^="wear-piece-"]');
  await expect(list.first()).toBeVisible();
  await page.getByTestId('wear-piece-nk-rani-kundan').click();
  await expect(page.getByTestId('model-figure')).toHaveAttribute('data-wearing', 'nk-rani-kundan');
  await expect(page.getByTestId('brand-wear')).toHaveAttribute('data-product', 'nk-rani-kundan');
});

test('magic mirror: the arch glints and the live try-on opens, asking before the camera starts', async ({ page, viewport }) => {
  test.skip((viewport?.width ?? 1440) < 900, 'desktop showroom');
  await page.goto('/?skipintro#/');
  await page.getByTestId('magic-mirror').first().click();
  await expect(page.getByTestId('mirror-glint')).toHaveCount(1);
  await expect(page.getByTestId('try-on')).toBeVisible();
  await expect(page).toHaveURL(/#\/try-on\?.*m=camera/);
  await expect(page.getByTestId('camera-notice')).toBeVisible();
  await expect(page.getByTestId('camera-live')).toHaveCount(0);
});

test('phones: tilting moves the showroom layers, and it can be turned off', async ({ page, viewport }) => {
  test.skip((viewport?.width ?? 1440) >= 900, 'phone showroom');
  await page.goto('/?skipintro#/');
  const toggle = page.getByTestId('tilt-toggle');
  // off until the visitor turns it on
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  const front = page.getByTestId('showroom-stage').locator('img[src*="foreground"]').locator('..');
  const tiltTo = (gamma: number) => page.evaluate((g) => {
    window.dispatchEvent(Object.assign(new Event('deviceorientation'), { alpha: 0, beta: 40, gamma: g }));
  }, gamma);
  await tiltTo(0);
  await tiltTo(10);
  await expect.poll(() => front.evaluate((el) => getComputedStyle(el).transform)).not.toBe('none');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
});
