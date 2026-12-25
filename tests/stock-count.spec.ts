import { expect, test } from '@playwright/test';

test.setTimeout(90_000);

test('the owner hides "Only N left"; the shop then says In stock', async ({ page, viewport }) => {
  test.skip((viewport?.width ?? 1440) < 900, 'admin on desktop');
  // make the first active piece low on stock (2 left) in the demo data
  await page.goto('/?skipintro');
  await page.waitForTimeout(800);
  const name = await page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('ai-demo-db-v1')!);
    const p = db.products.find((x: { status: string }) => x.status === 'active');
    db.inventory[p.id] = { on_hand: 2, reserved: 0, damaged: 0 };
    p.low_stock_threshold = 5;
    localStorage.setItem('ai-demo-db-v1', JSON.stringify(db));
    return p.name as string;
  });
  await page.reload();
  const card = page.getByTestId('shop-list').locator('li').filter({ hasText: name }).first();
  await expect(card.getByTestId('card-stock')).toHaveText('Only 2 left');

  await page.goto('/#/admin');
  await page.getByLabel('Email').fill('owner@demo.aurum');
  await page.getByLabel('Password').fill('Owner#2026');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  await page.goto('/#/admin/inventory');
  const sw = page.getByTestId('stock-count-switch').getByRole('switch');
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  await sw.click();
  await expect(page.getByText('The shop now shows "In stock" instead of the count')).toBeVisible();
  await expect(sw).toHaveAttribute('aria-checked', 'false');

  await page.goto('/?skipintro');
  const again = page.getByTestId('shop-list').locator('li').filter({ hasText: name }).first();
  await expect(again.getByTestId('card-stock')).toHaveText('In stock');
  await again.locator('h3').click();
  await expect(page.getByTestId('detail-stock')).toHaveText('In stock');
});
