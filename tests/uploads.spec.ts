import { expect, test } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import sharp from 'sharp';

/** A phone-sized photo that is far over 5 MB as a PNG (noise does not compress). */
const bigPng = () => sharp(randomBytes(2600 * 2600 * 3), { raw: { width: 2600, height: 2600, channels: 3 } }).png({ compressionLevel: 1 }).toBuffer();
test.setTimeout(60_000);
test('a try-on photo over 5 MB is made smaller and uploads', async ({ page, viewport }) => {
  test.skip((viewport?.width ?? 1440) < 900, 'admin side menu on desktop');
  await page.goto('/#/admin');
  await page.getByLabel('Email').fill('owner@demo.aurum');
  await page.getByLabel('Password').fill('Owner#2026');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('link', { name: 'Try-On Assets' }).click();
  await page.getByTestId('tryon-readiness').getByRole('button', { name: /Rings/ }).click();
  const row = page.getByTestId('tryon-table').getByRole('row').filter({ hasText: 'Navaratna Cocktail Ring' });
  await row.getByRole('button', { name: 'Add' }).click();
  const editor = page.getByTestId('tryon-editor');
  await editor.getByLabel('Try-on image').setInputFiles({ name: 'phone-photo.png', mimeType: 'image/png', buffer: await bigPng() });
  await expect(page.getByRole('button', { name: 'Publish' })).toBeEnabled({ timeout: 20000 });
  await expect(editor.getByText('Images must be under 5 MB')).toHaveCount(0);
});
