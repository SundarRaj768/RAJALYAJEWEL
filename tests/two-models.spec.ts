import { expect, test } from '@playwright/test';
import { TRYON_ON, TRYON_OFF_REASON } from './helpers/features.ts';

test.skip(!TRYON_ON, TRYON_OFF_REASON);

test.beforeEach(async ({ context }) => {
  await context.addInitScript(() => { sessionStorage.setItem('ai-intro-seen', '1'); sessionStorage.setItem('ai-showroom-view', 'room'); });
});

const archPhoto = (page: import('@playwright/test').Page) => page.getByTestId('model-figure').locator('img').first();

test('each new visit shows the other model in the showroom arch; a reload keeps her', async ({ context, viewport }) => {
  test.skip((viewport?.width ?? 1440) < 900, 'desktop showroom');
  const first = await context.newPage();
  await first.goto('/?skipintro#/');
  await expect(archPhoto(first)).toHaveAttribute('src', /looks\/ivory-temple-md\.webp/);
  await first.reload();
  await expect(archPhoto(first)).toHaveAttribute('src', /looks\/ivory-temple-md\.webp/);

  // a new visit (new tab) shows the second model
  const second = await context.newPage();
  await second.goto('/?skipintro#/');
  await expect(archPhoto(second)).toHaveAttribute('src', /looks\/ivory-temple-b-md\.webp/);
  // she wears the pieces too: tapping a piece shows her photo of that look
  await second.getByRole('button', { name: 'Necklaces', exact: true }).first().click();
  await second.getByTestId('wear-piece-nk-lakshmi-emerald').click();
  await expect(archPhoto(second)).toHaveAttribute('src', /looks\/emerald-temple-b-md\.webp/);

  // and the next visit is back to the first model
  const third = await context.newPage();
  await third.goto('/?skipintro#/');
  await expect(archPhoto(third)).toHaveAttribute('src', /looks\/ivory-temple-md\.webp/);
});

test('the product page shows the visit\'s model', async ({ context }) => {
  await context.addInitScript(() => { if (!sessionStorage.getItem('ai-model-visit')) sessionStorage.setItem('ai-model-visit', 'b'); });
  const page = await context.newPage();
  await page.goto('/?skipintro#/product/nk-gajalakshmi');
  const view = page.getByRole('button', { name: 'On the model', exact: true });
  await expect(view.locator('img')).toHaveAttribute('src', /maroon-temple-b-thumb/);
  await view.click();
  await expect(page.getByTestId('detail-on-model').locator('img').first()).toHaveAttribute('src', /maroon-temple-b/);
});
