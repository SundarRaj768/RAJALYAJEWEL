import { expect, test } from '@playwright/test';

/** Phase 4.7b: the owner fills in invoice details, creates an invoice for a paid order; the customer opens it. */
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('__fresh')) {
      localStorage.clear();
      sessionStorage.setItem('__fresh', '1');
    }
    sessionStorage.setItem('ai-intro-seen', '1');
  });
});

test('owner creates an invoice for a paid order and the customer can open it', async ({ page, viewport }) => {
  test.skip((viewport?.width ?? 1440) < 1000, 'admin runs on desktop');
  test.setTimeout(90_000);
  await page.goto('/?skipintro#/');
  await page.waitForFunction(() => !!localStorage.getItem('ai-demo-db-v1') && !!localStorage.getItem('ai-catalogue-v2'));
  await page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('ai-demo-db-v1')!);
    db.checkout = { checkout_enabled: true, shipping_fee_minor: 15000, free_shipping_above_minor: null, ship_states: [], gst_registered: true, prices_include_tax: true, min_order_minor: 0,
      order_prefix: 'RJ', reservation_minutes: 30, cod_enabled: true, cod_max_order_minor: null, upi_enabled: false, upi_id: null, upi_payee_name: null, site_url: null };
    localStorage.setItem('ai-demo-db-v1', JSON.stringify(db));
    localStorage.setItem('ai-bag-v1', JSON.stringify([{ kind: 'item', productId: 'er-tara-drops', quantity: 1 }]));
  });
  await page.goto('/#/checkout');
  await expect(page.getByText('Checking out as a guest.')).toBeVisible();
  await page.getByLabel('Full name').first().fill('Meena R');
  await page.getByLabel('Email').fill('meena@example.com');
  await page.getByLabel('Mobile number').first().fill('9876543210');
  await page.getByLabel('Full name').nth(1).fill('Meena R');
  await page.getByLabel('Mobile number').nth(1).fill('9876543210');
  await page.getByLabel('PIN code').fill('625001');
  await page.getByLabel('Address line 1').fill('12 Temple Street');
  await page.getByLabel('City / town').fill('Madurai');
  await page.getByTestId('pay-cod').check();
  const total = (await page.getByTestId('quote-total').textContent())!.trim();
  await page.getByTestId('place-order').click();
  await expect(page.getByTestId('order-page')).toBeVisible();
  const orderUrl = page.url();
  const token = /order\/([0-9a-f]{48})/.exec(orderUrl)![1];
  // the cash has been collected (payment confirmation itself is covered in the payments tests)
  await page.evaluate((t) => {
    const db = JSON.parse(localStorage.getItem('ai-demo-db-v1')!);
    const o = db.orders.find((x: { token: string }) => x.token === t);
    o.payment_status = 'paid'; o.paid_at = new Date().toISOString();
    localStorage.setItem('ai-demo-db-v1', JSON.stringify(db));
  }, token);

  await page.goto('/#/admin');
  await page.getByLabel('Email').fill('owner@demo.aurum');
  await page.getByLabel('Password').fill('Owner#2026');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'Orders', exact: true }).click();
  await page.getByRole('row').filter({ hasText: 'Meena R' }).first().click();
  const panel = page.getByTestId('invoice-panel');
  await panel.getByRole('button', { name: 'Create invoice' }).click();
  await expect(page.getByTestId('toast').filter({ hasText: 'Add your business name' }).first()).toBeVisible();
  await page.keyboard.press('Escape');

  await page.getByRole('link', { name: 'Checkout' }).click();
  const box = page.getByTestId('invoice-settings');
  await box.getByLabel('Business name (as registered)').fill('Rajalya Jewel');
  await box.getByLabel('Business address').fill('1 Main Road, Madurai 625001');
  await box.getByLabel('State').selectOption('Tamil Nadu');
  await box.getByLabel('GSTIN').fill('33ABCDE1234F1X5');
  await page.getByRole('button', { name: 'Save invoice details' }).click();
  await expect(box.getByText('A GSTIN has 15 characters')).toBeVisible();
  await box.getByLabel('GSTIN').fill('33ABCDE1234F1Z5');
  await page.getByRole('button', { name: 'Save invoice details' }).click();
  await expect(page.getByTestId('toast').filter({ hasText: 'Invoice details saved' }).first()).toBeVisible();

  await page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'Orders', exact: true }).click();
  await page.getByRole('row').filter({ hasText: 'Meena R' }).first().click();
  await panel.getByRole('button', { name: 'Create invoice' }).click();
  await expect(page.getByTestId('admin-invoice-number')).toHaveText(/^INV\/\d{4}-\d{2}\/0001$/);

  await page.goto(orderUrl);
  await page.getByTestId('invoice-link').click();
  const inv = page.getByTestId('invoice');
  await expect(inv).toContainText('Tax invoice');
  await expect(inv).toContainText('GSTIN: 33ABCDE1234F1Z5');
  await expect(inv).toContainText('CGST');
  await expect(inv).toContainText('Place of supply: Tamil Nadu');
  await expect(page.getByTestId('invoice-total')).toContainText(total.replace(/\.00$/, ''));
  await page.goto(`/#/invoice/${'0'.repeat(48)}`);
  await expect(page.getByText('No invoice yet')).toBeVisible();
});
