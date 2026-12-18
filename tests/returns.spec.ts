import { expect, test } from '@playwright/test';

/** Phase 4.7d: owner sets up returns; the customer asks from the order page; staff approve, receive and record the refund. */
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('__fresh')) {
      localStorage.clear();
      sessionStorage.setItem('__fresh', '1');
    }
    sessionStorage.setItem('ai-intro-seen', '1');
  });
});
const toast = (page: import('@playwright/test').Page, t: string) => expect(page.getByTestId('toast').filter({ hasText: t }).first()).toBeVisible();

test('return: off by default, owner turns it on, customer asks, shop approves, receives and refunds', async ({ page, viewport }) => {
  test.skip((viewport?.width ?? 1440) < 1000, 'admin runs on desktop');
  test.setTimeout(120_000);
  await page.goto('/?skipintro#/');
  await page.waitForFunction(() => !!localStorage.getItem('ai-demo-db-v1') && !!localStorage.getItem('ai-catalogue-v2'));
  await page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('ai-demo-db-v1')!);
    db.checkout = { checkout_enabled: true, shipping_fee_minor: 15000, free_shipping_above_minor: null, ship_states: [], gst_registered: false, prices_include_tax: true, min_order_minor: 0,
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
  await page.getByTestId('place-order').click();
  await expect(page.getByTestId('order-page')).toBeVisible();
  const orderUrl = page.url();
  // delivered yesterday and the cash collected (those steps are covered in the shipping and payment tests)
  await page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('ai-demo-db-v1')!);
    const o = db.orders[0];
    o.status = 'delivered'; o.payment_status = 'paid'; o.paid_at = new Date().toISOString();
    const t = new Date(Date.now() - 86_400_000).toISOString();
    o.shipment = { courier: 'Test Courier', courier_id: null, tracking_number: '', tracking_url: null, expected_delivery: null, shipped_at: t, delivered_at: t };
    localStorage.setItem('ai-demo-db-v1', JSON.stringify(db));
  });
  await page.reload();
  await expect(page.getByTestId('return-card')).toContainText('Returns are not offered online');

  await page.goto('/#/admin');
  await page.getByLabel('Email').fill('owner@demo.aurum');
  await page.getByLabel('Password').fill('Owner#2026');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('link', { name: 'Checkout' }).click();
  const box = page.getByTestId('return-settings');
  await box.getByRole('switch', { name: 'Customers can ask to return pieces' }).click();
  await page.getByRole('button', { name: 'Save returns' }).click();
  await expect(box.getByText('Set how many days')).toBeVisible();
  await box.getByLabel('Days after delivery to ask').fill('7');
  await box.getByLabel('Return policy shown to customers (optional)').fill('Unworn pieces in their original box.');
  await page.getByRole('button', { name: 'Save returns' }).click();
  await toast(page, 'Returns saved');

  await page.goto(orderUrl);
  const card = page.getByTestId('return-card');
  await expect(card).toContainText('Unworn pieces in their original box.');
  await card.getByRole('button', { name: 'Request a return' }).click();
  await card.getByRole('button', { name: 'Send request' }).click();
  await expect(card.getByText('Choose the pieces to return')).toBeVisible();
  await card.getByLabel(/How many/).selectOption('1');
  await card.getByLabel('Reason').selectOption('damaged');
  await card.getByLabel('Anything else? (optional)').fill('One drop has a bent hook');
  await card.getByRole('button', { name: 'Send request' }).click();
  await expect(page.getByTestId('return-status')).toContainText('Requested');

  await page.goto('/#/admin');
  await page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'Returns', exact: true }).click();
  const row = page.getByTestId('admin-returns').getByRole('listitem').first();
  await expect(row).toContainText('One drop has a bent hook');
  await row.getByRole('button', { name: 'Approve' }).click();
  await toast(page, 'Return approved');
  await page.getByRole('tab', { name: 'Coming back' }).click();
  await page.getByTestId('admin-returns').getByRole('button', { name: 'Pieces received' }).click();
  await toast(page, 'pieces back in stock');
  await page.getByRole('tab', { name: 'Received', exact: true }).click();
  const form = page.getByTestId('refund-form');
  await form.getByLabel('Refund reference').fill('UPI-778899');
  await form.getByRole('button', { name: 'Record refund' }).click();
  await expect(form.getByText('Tick this only after')).toBeVisible();
  await form.getByRole('checkbox').check();
  await form.getByRole('button', { name: 'Record refund' }).click();
  await toast(page, 'Refund recorded');

  await page.goto(orderUrl);
  await expect(page.getByTestId('return-status')).toContainText('Refunded');
  await expect(page.getByTestId('return-status')).toContainText('Refund of');
});
