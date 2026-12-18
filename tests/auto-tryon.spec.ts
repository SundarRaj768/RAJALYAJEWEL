import { expect, test } from '@playwright/test';
import sharp from 'sharp';

/** A product photo as shops take them: the piece on a plain cream background. */
const photo = () => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><rect width="600" height="600" fill="#f7efe9"/>
  <path d="M80 20 Q300 500 520 20" stroke="#c8962e" stroke-width="18" fill="none"/>
  <circle cx="300" cy="400" r="60" fill="#b07d22"/><circle cx="300" cy="490" r="16" fill="#eae3da" stroke="#9c8f80" stroke-width="3"/></svg>`)).jpeg().toBuffer();

test('saving a new product with its photo makes the try-on image by itself, and the showroom model can wear it', async ({ page, viewport }) => {
  test.skip((viewport?.width ?? 1440) < 900, 'admin editor on desktop');
  test.setTimeout(60_000);
  await page.route('**/api/describe', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ suggestion: {
    category: 'necklaces', name: 'Cream Test Temple Necklace', description: 'A temple necklace with a round pendant.', design_style: 'temple', occasion: 'festive',
    colour: 'gold', stone_type: 'pearl drop', finish: 'antique gold-tone', alt: 'A temple necklace' } }) }));
  await page.goto('/#/admin');
  await page.getByLabel('Email').fill('owner@demo.aurum');
  await page.getByLabel('Password').fill('Owner#2026');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  await page.goto('/#/admin/products/new');
    await page.getByTestId('upload-product').setInputFiles({ name: 'cream-necklace.jpg', mimeType: 'image/jpeg', buffer: await photo() });
  await expect(page.getByLabel('Product name')).toHaveValue('Cream Test Temple Necklace');
  await page.getByLabel('Selling price (₹)').fill('12500');
  await page.getByRole('button', { name: 'Create product' }).click();
  await expect(page.getByTestId('toast').filter({ hasText: 'Try-on ready' }).first()).toBeVisible({ timeout: 20_000 });

  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByTestId('toast').filter({ hasText: 'published' }).first()).toBeVisible();

  // the try-on image is published, see-through, with its own placement
  await page.getByRole('link', { name: 'Try-On Assets' }).click();
  await page.getByTestId('tryon-readiness').getByRole('button', { name: /Necklaces/ }).click();
  await expect(page.getByTestId('tryon-table').getByRole('row').filter({ hasText: 'Cream Test Temple Necklace' })).toContainText('Ready');

  // and in the showroom she wears it on a tap
  await page.goto('/?skipintro#/');
  const tile = page.getByTestId('vitrine-necklaces').getByRole('button', { name: /Cream Test Temple Necklace/ });
  await expect(tile).toHaveAttribute('data-wear', 'on-model');
  await tile.click();
  await expect(page.getByTestId('dress-layer').first()).toBeVisible();
  if (process.env.SHOT) { await page.waitForTimeout(1500); await page.getByTestId('dress-frame').screenshot({ path: process.env.SHOT }); }
});

test('in Try-On Assets the piece is moved by dragging it and sized with the buttons', async ({ page, viewport }) => {
  test.skip((viewport?.width ?? 1440) < 900, 'admin editor on desktop');
  test.setTimeout(60_000);
  await page.route('**/api/describe', (r) => r.fulfill({ status: 404, body: '' }));
  await page.goto('/#/admin');
  await page.getByLabel('Email').fill('owner@demo.aurum');
  await page.getByLabel('Password').fill('Owner#2026');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  await page.goto('/#/admin/products/new');
  await page.getByTestId('upload-product').setInputFiles({ name: 'drag-necklace.jpg', mimeType: 'image/jpeg', buffer: await photo() });
  await page.getByLabel('Product name').fill('Drag Test Necklace');
  await page.getByLabel('Category').selectOption({ label: 'Necklaces' });
  await page.getByLabel('Selling price (₹)').fill('900');
  await page.getByRole('button', { name: 'Create product' }).click();
  await expect(page.getByTestId('toast').filter({ hasText: 'Try-on ready' }).first()).toBeVisible({ timeout: 20_000 });
  await page.getByRole('link', { name: 'Try-On Assets' }).click();
  await page.getByTestId('tryon-readiness').getByRole('button', { name: /Necklaces/ }).click();
  await page.getByTestId('tryon-table').getByRole('row').filter({ hasText: 'Drag Test Necklace' }).getByRole('button', { name: 'Edit' }).click();

  const across = page.getByLabel('Left / right'), upDown = page.getByLabel('Up / down'), size = page.getByLabel('Size', { exact: true });
  const [x0, y0, s0] = [Number(await across.inputValue()), Number(await upDown.inputValue()), Number(await size.inputValue())];
  const box = (await page.getByTestId('tryon-preview').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 5; i++) await page.mouse.move(box.x + box.width / 2 + i * 8, box.y + box.height / 2 + i * 6);
  await page.mouse.up();
  await expect.poll(async () => Number(await across.inputValue())).toBeGreaterThan(x0 + 0.05);
  await expect.poll(async () => Number(await upDown.inputValue())).toBeGreaterThan(y0 + 0.03);
  await page.getByRole('button', { name: 'Bigger' }).click();
  await expect.poll(async () => Number(await size.inputValue())).toBeGreaterThan(s0);
  await page.getByRole('button', { name: 'Full photo' }).click();
  await expect(page.getByRole('button', { name: 'Close up' })).toBeVisible();
});

