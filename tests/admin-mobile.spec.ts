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
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await page.screenshot({ path: `screenshots/admin-phone-${page.viewportSize()!.width}.png` });
});
