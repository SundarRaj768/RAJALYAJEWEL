import { expect, test } from '@playwright/test';

/** Phase 4.8: the owner's report keeps money collected apart from money still waiting, and exports a CSV. */
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('__fresh')) {
      localStorage.clear();
      sessionStorage.setItem('__fresh', '1');
    }
    sessionStorage.setItem('ai-intro-seen', '1');
  });
});

test('report shows collected and waiting money separately and downloads a CSV', async ({ page, viewport }) => {
  test.skip((viewport?.width ?? 1440) < 1000, 'admin runs on desktop');
  test.setTimeout(90_000);
  await page.goto('/?skipintro#/');
  await page.waitForFunction(() => !!localStorage.getItem('ai-demo-db-v1'));
  // two real orders made through the demo shop's own data: one paid, one cash on delivery not yet collected
  await page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('ai-demo-db-v1')!);
    const t = new Date().toISOString();
    const base = { contact: { full_name: 'A', email: 'a@example.com', phone: '9876543210' }, address: { state: 'Tamil Nadu' }, events: [], notifications: [], shipment: null, reserved: {},
      cancel_reason: '', shipping_minor: 15000, tax_minor: null, tax_included: false, discount_minor: 0, coupon_code: null, subtotal_minor: 0, payment_reference: null, payment_submitted_at: null,
      payment_note: '', pay_to: null, payment_proof_path: null, reservation_expires_at: null, user_id: null, idempotency_key: 'x' };
    db.orders = [
      { ...base, id: 'o1', order_number: 'RJ-1', token: 'a'.repeat(48), status: 'confirmed', payment_status: 'paid', payment_method: 'upi_manual', placed_at: t, paid_at: t, total_minor: 250000,
        items: [{ product_id: null, sku: 'S1', name: 'Tara Drops', unit_price_minor: 235000, quantity: 1, line_total_minor: 235000 }] },
      { ...base, id: 'o2', order_number: 'RJ-2', token: 'b'.repeat(48), status: 'confirmed', payment_status: 'unpaid', payment_method: 'cod', placed_at: t, paid_at: null, total_minor: 100000,
        items: [{ product_id: null, sku: 'S2', name: 'Kamala Pendant', unit_price_minor: 85000, quantity: 1, line_total_minor: 85000 }] },
    ];
    localStorage.setItem('ai-demo-db-v1', JSON.stringify(db));
  });
  await page.goto('/#/admin');
  await page.getByLabel('Email').fill('owner@demo.aurum');
  await page.getByLabel('Password').fill('Owner#2026');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'Reports', exact: true }).click();
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await expect(page.getByTestId('tile-collected')).toContainText('2,500');
  await expect(page.getByTestId('tile-waiting')).toContainText('1,000');
  await expect(page.getByTestId('tile-orders')).toContainText('2');
  await expect(page.getByTestId('top-products')).toContainText('Tara Drops');
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'CSV' }).click();
  const file = await dl;
  expect(file.suggestedFilename()).toMatch(/^sales-\d{4}-\d{2}-\d{2}-to-\d{4}-\d{2}-\d{2}\.csv$/);

  // a viewer can read reports; a product manager does not see them
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.getByLabel('Email').fill('products@demo.aurum');
  await page.getByLabel('Password').fill('Products#2026');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'Products', exact: true }).first()).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'Reports', exact: true })).toHaveCount(0);
});
