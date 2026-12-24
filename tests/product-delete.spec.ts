import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

async function signIn(page: Page) {
  await page.goto('/#/admin');
  await page.getByLabel('Email').fill('owner@demo.aurum');
  await page.getByLabel('Password').fill('Owner#2026');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
}

test.setTimeout(90_000);

test('the owner deletes a never-ordered copy for good; an ordered piece is refused', async ({ page, viewport }) => {
  test.skip((viewport?.width ?? 1440) < 900, 'admin products table on desktop');
  await signIn(page);
  await page.goto('/#/admin/products');
  await expect(page.getByRole('heading', { name: 'Products' })).toBeVisible();

  // a double tap on duplicate makes one copy only
  const first = page.getByTestId('product-row').first();
  const name = (await first.locator('a span.font-medium').textContent())!.trim();
  const dup = first.getByRole('button', { name: `Duplicate ${name}` });
  await dup.dblclick();
  await expect(page.getByText(/Draft copy created/)).toHaveCount(1);
  await page.goto('/#/admin/products');
  await page.getByPlaceholder('Search name, SKU or material').fill('(copy)');
  await expect(page.getByTestId('product-row')).toHaveCount(1);

  // delete the copy for good
  const copyRow = page.getByTestId('product-row').first();
  await copyRow.getByTestId('product-delete').click();
  await expect(page.getByRole('dialog')).toContainText('cannot be undone');
  await page.getByRole('button', { name: 'Delete for good' }).click();
  await expect(page.getByText(/deleted$/)).toBeVisible();
  await expect(page.getByTestId('product-row')).toHaveCount(0);

  // a piece that is in an order cannot be deleted (the demo has no orders, so place one in the demo data)
  const id = await page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('ai-demo-db-v1')!);
    const p = db.products[0];
    db.orders = [...(db.orders ?? []), { id: 'o-del', order_number: 'RJ-TEST', items: [{ product_id: p.id, sku: p.sku, name: p.name, unit_price_minor: 100, quantity: 1, line_total_minor: 100 }] }];
    localStorage.setItem('ai-demo-db-v1', JSON.stringify(db));
    return p.sku as string;
  });
  await page.reload();
  await page.getByPlaceholder('Search name, SKU or material').fill(id);
  await expect(page.getByTestId('product-row')).toHaveCount(1);
  await page.getByTestId('product-row').first().getByTestId('product-delete').click();
  await expect(page.getByText(/can't be deleted\. Archive it instead\./)).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByTestId('product-row')).toHaveCount(1);
});
