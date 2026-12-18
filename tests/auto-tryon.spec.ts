import { expect, test } from '@playwright/test';
import sharp from 'sharp';
import { TRYON_ON, TRYON_OFF_REASON } from './helpers/features.ts';

test.skip(!TRYON_ON, TRYON_OFF_REASON);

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
  await expect(page.getByRole('button', { name: 'Remove photo' })).toHaveCount(1, { timeout: 15_000 });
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
  const preview = page.getByTestId('tryon-preview');
  const box = (await preview.boundingBox())!;
  // pressing beside the piece does nothing
  await page.mouse.move(box.x + 4, box.y + box.height - 4);
  await page.mouse.down();
  await page.mouse.move(box.x + 60, box.y + box.height - 40, { steps: 4 });
  await page.mouse.up();
  expect(Number(await across.inputValue())).toBeCloseTo(x0, 3);
  // dragging the piece itself moves it
  const [cx, cy] = JSON.parse((await preview.getAttribute('data-piece'))!) as [number, number];
  const sx = box.x + cx * box.width, sy = box.y + cy * box.height;
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  for (let i = 1; i <= 5; i++) await page.mouse.move(sx + i * 8, sy + i * 6);
  await page.mouse.up();
  await expect.poll(async () => Number(await across.inputValue())).toBeGreaterThan(x0 + 0.05);
  await expect.poll(async () => Number(await upDown.inputValue())).toBeGreaterThan(y0 + 0.03);
  await page.getByRole('button', { name: 'Bigger' }).click();
  await expect.poll(async () => Number(await size.inputValue())).toBeGreaterThan(s0);
  await page.getByRole('button', { name: 'Full photo' }).click();
  await expect(page.getByRole('button', { name: 'Close up' })).toBeVisible();
  // a mistake is one tap away from undone
  await page.getByRole('button', { name: 'Undo changes' }).click();
  await expect.poll(async () => Number(await across.inputValue())).toBeCloseTo(x0, 3);
  await expect.poll(async () => Number(await size.inputValue())).toBeCloseTo(s0, 3);
  // and the try-on can be made again from the product photo
  await page.getByRole('button', { name: 'Make again from product photo' }).click();
  await expect(page.getByText('Made again from the product photo')).toBeVisible({ timeout: 15_000 });

  // AI finish: our picture and the piece go to the site's free AI route; the answer is shown beside it
  let parts: string[] = [];
  await page.route('**/api/enhance', async (r) => {
    const body = r.request().postDataBuffer()?.toString('latin1') ?? '';
    parts = [...body.matchAll(/name="(\w+)"/g)].map((m) => m[1]);
    const png = (await sharp({ create: { width: 64, height: 100, channels: 3, background: '#c8962e' } }).png().toBuffer()).toString('base64');
    await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ image: `data:image/png;base64,${png}` }) });
  });
  await page.getByRole('button', { name: '✨ AI finish' }).click();
  await expect(page.getByTestId('ai-finish-result')).toBeVisible({ timeout: 15_000 });
  expect(parts).toEqual(['scene', 'piece', 'kind']);
  await expect(page.getByRole('link', { name: 'Download' })).toBeVisible();
});

test('a necklace bends: pulling one chain end moves that side only, and publishing saves the bent chain', async ({ page, viewport }) => {
  test.skip((viewport?.width ?? 1440) < 900, 'admin editor on desktop');
  test.setTimeout(60_000);
  await page.addInitScript(() => localStorage.setItem('ai-standing', '1'));
  await page.route('**/api/describe', (r) => r.fulfill({ status: 404, body: '' }));
  await page.goto('/#/admin');
  await page.getByLabel('Email').fill('owner@demo.aurum');
  await page.getByLabel('Password').fill('Owner#2026');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  await page.goto('/#/admin/products/new');
  await page.getByTestId('upload-product').setInputFiles({ name: 'bend-necklace.jpg', mimeType: 'image/jpeg', buffer: process.env.BEND_PHOTO ? (await import('node:fs')).readFileSync(process.env.BEND_PHOTO) : await photo() });
  await expect(page.getByRole('button', { name: 'Remove photo' })).toHaveCount(1, { timeout: 15_000 });
  await page.getByLabel('Product name').fill('Bend Test Necklace');
  await page.getByLabel('Category').selectOption({ label: 'Necklaces' });
  await page.getByLabel('Selling price (₹)').fill('900');
  await page.getByRole('button', { name: 'Create product' }).click();
  await expect(page.getByTestId('toast').filter({ hasText: 'Try-on ready' }).first()).toBeVisible({ timeout: 20_000 });
  await page.getByRole('link', { name: 'Try-On Assets' }).click();
  await page.getByTestId('tryon-readiness').getByRole('button', { name: /Necklaces/ }).click();
  await page.getByTestId('tryon-table').getByRole('row').filter({ hasText: 'Bend Test Necklace' }).getByRole('button', { name: 'Edit' }).click();

  const canvas = page.getByTestId('tryon-preview');
  await expect(canvas).not.toHaveAttribute('data-dots', /.+/); // dots only while shaping
  await page.getByRole('button', { name: 'Shape chain' }).click();
  await expect(canvas).toHaveAttribute('data-dots', /\[\[/);
  const before = JSON.parse((await canvas.getAttribute('data-dots'))!) as [number, number][];
  if (process.env.BEND_SHOT) await canvas.screenshot({ path: process.env.BEND_SHOT.replace('.png', '-before.png') });
  const box = (await canvas.boundingBox())!;
  const [lx, ly] = [box.x + before[0][0] * box.width, box.y + before[0][1] * box.height];
  await page.mouse.move(lx, ly);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(lx + i, ly - i * 5);
  await page.mouse.up();
  await expect(page.getByRole('button', { name: 'Straighten' })).toBeVisible();
  const after = JSON.parse((await canvas.getAttribute('data-dots'))!) as [number, number][];
  expect(after[0][1]).toBeLessThan(before[0][1] - 0.02);            // the left end went up
  expect(Math.abs(after[1][1] - before[1][1])).toBeLessThan(0.005); // the right end stayed
  if (process.env.BEND_SHOT) await canvas.screenshot({ path: process.env.BEND_SHOT });
  const across = Number(await page.getByLabel('Left / right').inputValue());
  expect(across).toBeCloseTo(0, 2); // the whole piece did not move

  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByTestId('toast').filter({ hasText: 'Published' }).first()).toBeVisible({ timeout: 20_000 });
  await page.getByTestId('tryon-table').getByRole('row').filter({ hasText: 'Bend Test Necklace' }).getByRole('button', { name: 'Edit' }).click();
  await expect(page.getByRole('button', { name: 'Straighten' })).toHaveCount(0); // saved into the image itself
  await page.getByRole('button', { name: 'Shape chain' }).click();
  const saved = JSON.parse((await page.getByTestId('tryon-preview').getAttribute('data-dots'))!) as [number, number][];
  expect(saved[0][1]).toBeLessThan(before[0][1] - 0.01);
});

