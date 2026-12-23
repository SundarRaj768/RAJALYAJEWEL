import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import sharp from 'sharp';

const photo = () => sharp({ create: { width: 1200, height: 1500, channels: 3, background: '#c98b6b' } }).jpeg().toBuffer();

async function signIn(page: Page) {
  await page.goto('/#/admin');
  await page.getByLabel('Email').fill('owner@demo.aurum');
  await page.getByLabel('Password').fill('Owner#2026');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
}

test.setTimeout(90_000);

test('shop by category: a tile per category, tapping one shows only its pieces', async ({ page }) => {
  await page.goto('/?skipintro#/');
  const row = page.getByTestId('shop-by-category');
  await expect(row).toBeVisible();
  const tiles = row.getByTestId('category-tile');
  expect(await tiles.count()).toBeGreaterThan(1);
  await expect(tiles.first().locator('img')).toHaveJSProperty('complete', true);
  const name = (await tiles.nth(1).locator('span.font-serif').textContent())!.trim();
  await tiles.nth(1).click();
  await expect(tiles.nth(1)).toHaveAttribute('aria-pressed', 'true');
  const labels = await page.getByTestId('shop-list').getByTestId('product-card').locator('p').first().allTextContents();
  expect(labels.length).toBeGreaterThan(0);
  // every card now belongs to that category
  for (const t of await page.getByTestId('shop-list').getByTestId('product-card').locator('p.uppercase').allTextContents()) expect(t.toLowerCase()).toBe(name.toLowerCase());
  // no banners until the owner adds some
  await expect(page.getByTestId('hero-banner')).toHaveCount(0);
});

test('the owner adds a banner; the shop shows it and Shop now opens the piece', async ({ page, viewport }) => {
  test.skip((viewport?.width ?? 1440) < 900, 'admin side menu on desktop');
  await signIn(page);
  await page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'Banners', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Banners' })).toBeVisible();
  await page.getByRole('button', { name: 'Add banner' }).first().click();
  const dlg = page.getByRole('dialog');
  // a photo is needed before it can show
  await dlg.getByLabel('Title', { exact: true }).fill('New: Kundan Emerald Set');
  await dlg.getByRole('button', { name: 'Save banner' }).click();
  await expect(dlg.getByRole('alert').first()).toContainText('Add a photo');
  await dlg.getByTestId('upload-showroom').setInputFiles({ name: 'model.jpg', mimeType: 'image/jpeg', buffer: await photo() });
  await expect(dlg.getByTestId('banner-photo')).toBeVisible({ timeout: 20000 });
  await dlg.getByLabel('Line under the title (optional)').fill('Handcrafted · free delivery');
  const select = dlg.getByLabel('Shop now opens');
  const piece = await select.locator('optgroup[label="A piece"] option').first().getAttribute('value');
  const pieceName = (await select.locator('optgroup[label="A piece"] option').first().textContent())!.trim();
  await select.selectOption(piece!);
  await dlg.getByRole('button', { name: 'Save banner' }).click();
  await expect(page.getByTestId('banner-row')).toHaveCount(1);
  await expect(page.getByTestId('banner-row')).toContainText('Showing now');

  await page.goto('/?skipintro#/');
  const hero = page.getByTestId('hero-banner');
  await expect(hero).toBeVisible();
  await expect(hero).toContainText('New: Kundan Emerald Set');
  await hero.getByTestId('hero-shop-now').click();
  await expect(page.getByTestId('product-detail')).toBeVisible();
  await expect(page.getByTestId('product-detail').getByRole('heading', { level: 1 })).toHaveText(pieceName);
});

test('a hidden or ended banner is not shown', async ({ page, viewport }) => {
  test.skip((viewport?.width ?? 1440) < 900, 'admin side menu on desktop');
  await signIn(page);
  await page.goto('/#/admin/banners');
  await page.getByRole('button', { name: 'Add banner' }).first().click();
  const dlg = page.getByRole('dialog');
  await dlg.getByTestId('upload-showroom').setInputFiles({ name: 'old.jpg', mimeType: 'image/jpeg', buffer: await photo() });
  await expect(dlg.getByTestId('banner-photo')).toBeVisible({ timeout: 20000 });
  await dlg.getByLabel('Title', { exact: true }).fill('Last Diwali');
  await dlg.getByLabel('Show from (optional)').fill('2025-10-01');
  await dlg.getByLabel('Show until (optional)').fill('2025-10-31');
  await dlg.getByRole('button', { name: 'Save banner' }).click();
  await expect(page.getByTestId('banner-row')).toContainText('Ended');
  await page.goto('/?skipintro#/');
  await expect(page.getByTestId('shop-grid')).toBeVisible();
  await expect(page.getByTestId('hero-banner')).toHaveCount(0);
});
