import { expect, test } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import sharp from 'sharp';

/** A phone-sized photo that is far over 5 MB as a PNG (noise does not compress). */
const bigPng = () => sharp(randomBytes(2600 * 2600 * 3), { raw: { width: 2600, height: 2600, channels: 3 } }).png({ compressionLevel: 1 }).toBuffer();
test.setTimeout(60_000);
test('a product photo over 5 MB is made smaller and uploads', async ({ page, viewport }) => {
  test.skip((viewport?.width ?? 1440) < 900, 'admin side menu on desktop');
  await page.goto('/#/admin');
  await page.getByLabel('Email').fill('owner@demo.aurum');
  await page.getByLabel('Password').fill('Owner#2026');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  await page.goto('/#/admin/products/new');
  await page.getByTestId('upload-product').setInputFiles({ name: 'phone-photo.png', mimeType: 'image/png', buffer: await bigPng() });
  await expect(page.getByTestId('toast').filter({ hasText: '1 photo added' }).first()).toBeVisible({ timeout: 30000 });
  await expect(page.getByRole('button', { name: 'Remove photo' })).toHaveCount(1);
  await expect(page.getByText('Images must be under 5 MB')).toHaveCount(0);
});

test('on iPhone/iPad (no WebP maker) a big photo still uploads, as a smaller JPEG', async ({ page, viewport }) => {
  test.skip((viewport?.width ?? 1440) < 900, 'admin side menu on desktop');
  // Safari's canvas cannot make WebP: it hands back a PNG instead
  await page.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (cb: BlobCallback, type?: string, q?: number) {
      return orig.call(this, cb, type === 'image/webp' ? 'image/png' : type, q);
    };
  });
  await page.goto('/#/admin');
  await page.getByLabel('Email').fill('owner@demo.aurum');
  await page.getByLabel('Password').fill('Owner#2026');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  await page.goto('/#/admin/products/new');
  const jpg = await sharp(randomBytes(3000 * 3000 * 3), { raw: { width: 3000, height: 3000, channels: 3 } }).jpeg({ quality: 100 }).toBuffer();
  expect(jpg.length).toBeGreaterThan(5 * 1024 * 1024);
  await page.getByTestId('upload-product').setInputFiles({ name: 'iphone-photo.jpg', mimeType: 'image/jpeg', buffer: jpg });
  await expect(page.getByTestId('toast').filter({ hasText: '1 photo added' }).first()).toBeVisible({ timeout: 30000 });
  await expect(page.getByText(/under 4\.5 MB|too large/)).toHaveCount(0);
});
