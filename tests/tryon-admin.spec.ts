import { expect, test } from '@playwright/test';
import { TRYON_ON, TRYON_OFF_REASON } from './helpers/features.ts';

test.skip(!TRYON_ON, TRYON_OFF_REASON);

/** Phase 5.3: the owner adds a try-on image for a piece that had none, places it, publishes it; shoppers can try it on. */
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('__fresh')) { localStorage.clear(); sessionStorage.setItem('__fresh', '1'); }
    sessionStorage.setItem('ai-intro-seen', '1');
  });
});

test('add, place and publish a try-on image; readiness and anonymous usage show in the admin', async ({ page, viewport }) => {
  test.skip((viewport?.width ?? 1440) < 1000, 'admin runs on desktop');
  test.setTimeout(120_000);
  // a shopper's try-on visit is counted (anonymously)
  await page.goto('/?skipintro#/try-on?p=er-kamala-jhumka');
  await page.getByTestId('try-er-tara-drops').click();
  await page.getByRole('button', { name: 'Close try-on' }).click();

  await page.goto('/#/admin');
  await page.getByLabel('Email').fill('owner@demo.aurum');
  await page.getByLabel('Password').fill('Owner#2026');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('link', { name: 'Try-On Assets' }).click();
  await expect(page.getByTestId('tryon-usage')).toContainText('Pieces tried on');
  const rings = page.getByTestId('tryon-readiness').getByRole('button', { name: /Rings/ });
  await expect(rings).toContainText('1 /');
  await rings.click();
  const row = page.getByTestId('tryon-table').getByRole('row').filter({ hasText: 'Navaratna Cocktail Ring' });
  await expect(row).toContainText('No try-on image');
  await row.getByRole('button', { name: 'Add' }).click();
  const editor = page.getByTestId('tryon-editor');
  await expect(page.getByRole('button', { name: 'Publish' })).toBeDisabled();
  await editor.getByLabel('Try-on image').setInputFiles('public/images/preview/p9_rg.webp');
  await expect(page.getByRole('button', { name: 'Publish' })).toBeEnabled();
  await editor.getByLabel('Size').fill('1.8');
  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByTestId('toast').filter({ hasText: 'Published' }).first()).toBeVisible();
  await expect(row).toContainText('Ready');
  await expect(rings).toContainText('2 /');

  // the shopper now gets the try-on button and the piece in try-on
  await page.goto('/?skipintro#/product/rg-navaratna');
  await expect(page.getByTestId('product-detail').getByTestId('try-on-rg-navaratna')).toBeVisible();
  await page.goto('/?skipintro#/try-on?p=rg-navaratna');
  await expect(page.getByTestId('try-rg-navaratna')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('try-on-notice')).toHaveCount(0);
});
