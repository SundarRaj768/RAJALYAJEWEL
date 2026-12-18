import { expect, test } from '@playwright/test';

test('admin sign-in and menu work on a phone', async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 1440) >= 1000, 'phone layout only');
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('__fresh')) { localStorage.clear(); sessionStorage.setItem('__fresh', '1'); }
  });
  await page.goto('/#/admin');
  await page.getByRole('button', { name: /Inventory manager/ }).click();
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  await page.getByRole('button', { name: 'Open menu' }).click();
  await page.getByRole('link', { name: 'Inventory', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Inventory' })).toBeVisible();
  await expect(page.getByTestId('admin-drawer')).toHaveCount(0);

  // the menu scrolls on its own (every item reachable) while the page behind stays still
  await page.setViewportSize({ width: page.viewportSize()!.width, height: 560 });
  await page.getByRole('button', { name: 'Open menu' }).click();
  const drawer = page.getByTestId('admin-drawer');
  await expect(drawer).toBeVisible();
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).toBe('hidden');
  const last = drawer.getByRole('link').last();
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport();
  // tapping the page you are already on just closes the menu
  await drawer.getByRole('link', { name: 'Inventory', exact: true }).click();
  await expect(drawer).toHaveCount(0);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).not.toBe('hidden');
  // the close button and Escape close it too
  await page.getByRole('button', { name: 'Open menu' }).click();
  await page.getByRole('button', { name: 'Close menu' }).click();
  await expect(drawer).toHaveCount(0);
  await page.getByRole('button', { name: 'Open menu' }).click();
  await page.keyboard.press('Escape');
  await expect(drawer).toHaveCount(0);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await page.screenshot({ path: `screenshots/admin-phone-${page.viewportSize()!.width}.png` });
});
