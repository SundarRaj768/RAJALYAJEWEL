import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { TRYON_ON } from './helpers/features.ts';

test.skip(TRYON_ON, 'The shop grid is the first screen only while model try-on is off');

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('ai-intro-seen', '1'));
});

const grid = (page: Page) => page.getByTestId('shop-grid');
const count = async (page: Page) => Number((await grid(page).getByText(/\d+ pieces?/).textContent())!.match(/\d+/)![0]);
const rupees = (t: string) => Number(t.replace(/[^\d]/g, ''));

test('the first screen is the shop: every piece as a card, with categories and sorting', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?skipintro#/');
  await expect(grid(page)).toBeVisible();
  await expect(page.getByTestId('dress-stage')).toHaveCount(0);
  const all = await count(page);
  expect(all).toBeGreaterThan(10);
  await expect(grid(page).getByTestId('product-card')).toHaveCount(all);
  // no try-on anywhere on the card
  await expect(grid(page).getByRole('button', { name: /try on/i })).toHaveCount(0);

  // a category shows only its pieces; All shows everything again
  await grid(page).getByTestId('shop-categories').getByRole('button', { name: 'Rings', exact: true }).click();
  const rings = await count(page);
  expect(rings).toBeGreaterThan(0);
  expect(rings).toBeLessThan(all);
  await grid(page).getByTestId('shop-categories').getByRole('button', { name: 'All', exact: true }).click();
  await expect.poll(() => count(page)).toBe(all);

  // price sorting
  await grid(page).getByTestId('shop-sort').selectOption('low');
  const prices = await grid(page).getByTestId('price-line').evaluateAll((els) => els.map((e) => (e.querySelector('span:not([class*="text-[#b3261e]"])')?.textContent ?? '')));
  const values = prices.map(rupees);
  expect(values).toEqual([...values].sort((a, b) => a - b));
  // a saving shows the MRP struck through and the percent off
  await expect(grid(page).getByTestId('price-line').filter({ hasText: 'MRP' }).first()).toContainText('%');
  expect(errors).toEqual([]);
});

test('a card adds to the bag; the bag keeps it', async ({ page }) => {
  await page.goto('/?skipintro#/');
  // the store's catalogue has arrived (the bag keeps only pieces it knows after a reload)
  await page.waitForFunction(() => !!localStorage.getItem('ai-catalogue-v2'));
  await grid(page).getByTestId('product-card').first().getByRole('button', { name: 'Add to Bag' }).click();
  await expect(page.getByTestId('bag-count')).toHaveText('1');
  await page.waitForFunction(() => (localStorage.getItem('ai-bag-v1') ?? '[]') !== '[]');
  await page.reload();
  await expect(page.getByTestId('bag-count')).toHaveText('1');
});

test('the product page: every photo with zoom and full screen, price, Buy now, details, delivery and similar pieces', async ({ page }) => {
  await page.goto('/?skipintro#/');
  const card = grid(page).getByTestId('product-card').nth(1);
  const name = (await card.locator('h3').textContent())!;
  await card.getByRole('button', { name: `View ${name}` }).click();
  const detail = page.getByTestId('product-detail');
  await expect(detail).toBeVisible();
  await expect(page).toHaveURL(/#\/product\//);
  await expect(detail.getByRole('heading', { level: 1 })).toHaveText(name);

  // photos: arrows and thumbnails change the photo; tapping opens full screen
  const main = detail.getByTestId('gallery-main');
  const first = await main.getAttribute('src');
  await detail.getByRole('button', { name: 'Next photo' }).first().click();
  await expect(main).not.toHaveAttribute('src', first!);
  await detail.getByRole('button', { name: 'Photo 1', exact: true }).click();
  await expect(main).toHaveAttribute('src', first!);
  await main.click();
  const box = page.getByTestId('lightbox');
  await expect(box).toBeVisible();
  await box.locator('img').dblclick();
  await page.keyboard.press('Escape');
  await expect(box).toHaveCount(0);
  await expect(detail).toBeVisible(); // Escape closed only the photos

  await expect(detail.getByTestId('product-specs')).toContainText('Product code');
  await expect(detail.getByTestId('shop-info')).toContainText('Delivery charges are shown at checkout');
  await expect(detail.getByTestId('similar-products').getByTestId('product-card').first()).toBeVisible();
  await expect(detail.getByRole('button', { name: /try-on/i })).toHaveCount(0);

  // Buy now: into the bag and on to checkout
  await detail.getByTestId('buy-now').click();
  await expect(page).toHaveURL(/#\/checkout/);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('ai-bag-v1') || '[]').length)).toBe(1);
});

test('admin: the try-on pages are gone from the menu', async ({ page, viewport }) => {
  test.skip((viewport?.width ?? 1440) < 900, 'desktop menu');
  await page.goto('/#/admin');
  await page.getByLabel('Email').fill('owner@demo.aurum');
  await page.getByLabel('Password').fill('Owner#2026');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  const menu = page.getByRole('navigation', { name: 'Admin' });
  await expect(menu.getByRole('link', { name: 'Products' })).toBeVisible();
  for (const gone of ['Try-On Assets', 'Placement Studio', 'Brand models']) await expect(menu.getByRole('link', { name: gone })).toHaveCount(0);
});
