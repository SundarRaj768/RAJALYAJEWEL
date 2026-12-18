import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

/** What the shop's Worker answers after reading a photo (the real one asks Cloudflare Workers AI). */
const SUGGESTION = {
  category: 'bridal', name: 'Gajalakshmi Temple Pearl Necklace',
  description: 'A temple necklace with a Gajalakshmi pendant. Pearl drops line the base.',
  design_style: 'temple', occasion: 'wedding', colour: 'gold, red, green', stone_type: 'red stones, green stones, pearl drops',
  finish: 'antique gold-tone', alt: 'A model wearing a temple necklace with pearl drops',
};

async function newProductWithPhoto(page: Page, reply: { status: number; body: unknown }) {
  const seen: { image?: string; categories?: string[] }[] = [];
  await page.route('**/api/describe', async (route) => {
    seen.push(JSON.parse(route.request().postData() ?? '{}'));
    await route.fulfill({ status: reply.status, contentType: 'application/json', body: JSON.stringify(reply.body) });
  });
  await page.goto('/#/admin');
  await page.getByLabel('Email').fill('products@demo.aurum');
  await page.getByLabel('Password').fill('Products#2026');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  await page.goto('/#/admin/products/new');
  await expect(page.getByTestId('fill-from-photo')).toBeDisabled(); // no photo yet
  await page.getByLabel('Photo link').fill('images/looks/maroon-temple.webp');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  return seen;
}

test('a new product\'s first photo fills the details it shows; price and weight stay for the owner', async ({ page, viewport }) => {
  test.skip((viewport?.width ?? 1440) < 900, 'admin editor on desktop');
  const seen = await newProductWithPhoto(page, { status: 200, body: { suggestion: SUGGESTION } });
  await expect(page.getByTestId('photo-reading')).toContainText('Filled from the photo');
  await expect(page.getByLabel('Product name')).toHaveValue(SUGGESTION.name);
  await expect(page.getByLabel('URL slug')).toHaveValue('gajalakshmi-temple-pearl-necklace');
  // the category changes from the first one (Necklaces) to what the photo shows
  await expect.poll(() => page.getByLabel('Category').evaluate((s: HTMLSelectElement) => s.selectedOptions[0].text)).toBe('Bridal Sets');
  await expect(page.getByLabel('Description')).toHaveValue(SUGGESTION.description);
  await expect(page.getByLabel('Stones')).toHaveValue(SUGGESTION.stone_type);
  await expect(page.getByLabel('Plating / finish')).toHaveValue('antique gold-tone');
  await expect(page.getByLabel('Selling price (₹)')).toHaveValue('');
  await expect(page.getByLabel('Weight (grams)')).toHaveValue('');
  // a small JPEG copy is what is sent, with the shop's own kinds
  expect(seen[0].image).toMatch(/^data:image\/jpeg;base64,/);
  expect(seen[0].categories).toContain('bangles');
});

test('what the owner typed is never overwritten, and a used-up day says so plainly', async ({ page, viewport }) => {
  test.skip((viewport?.width ?? 1440) < 900, 'admin editor on desktop');
  await newProductWithPhoto(page, { status: 429, body: { error: "Today's free photo reading is used up. Fill the details by hand, or try again tomorrow." } });
  await expect(page.getByTestId('photo-reading')).toContainText('used up');
  await expect(page.getByLabel('Product name')).toHaveValue('');

  await page.unroute('**/api/describe');
  await page.route('**/api/describe', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ suggestion: SUGGESTION }) }));
  await page.getByLabel('Product name').fill('My Own Name');
  await page.getByTestId('fill-from-photo').click();
  await expect(page.getByTestId('photo-reading')).toContainText('Filled from the photo');
  await expect(page.getByLabel('Product name')).toHaveValue('My Own Name');
  await expect(page.getByLabel('Description')).toHaveValue(SUGGESTION.description);
});
