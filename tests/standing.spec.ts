import { expect, test } from '@playwright/test';
import { TRYON_ON, TRYON_OFF_REASON } from './helpers/features.ts';

test.skip(!TRYON_ON, TRYON_OFF_REASON);

test('the showroom dresses a standing model, and the next visit shows the other one', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ai-standing', '1'));
  await page.goto('/?skipintro#/');
  const photo = page.getByTestId('dress-frame').locator('img').first();
  await expect(photo).toHaveAttribute('src', /stand-a-md\.webp/);
  // a new visit (new tab session) flips to the second model
  await page.evaluate(() => sessionStorage.clear());
  await page.reload();
  await expect(page.getByTestId('dress-frame').locator('img').first()).toHaveAttribute('src', /stand-b-md\.webp/);
});
