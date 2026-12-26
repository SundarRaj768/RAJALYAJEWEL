import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

/** Phase 4.4: manual UPI and cash on delivery. Only the owner marks an order paid, after checking the account (demo backend; same rules in PostgreSQL). */
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('__fresh')) {
      localStorage.clear();
      sessionStorage.setItem('__fresh', '1');
    }
    sessionStorage.setItem('ai-intro-seen', '1');
  });
});
const expectToast = (page: Page, text: string | RegExp) => expect(page.getByTestId('toast').filter({ hasText: text }).first()).toBeVisible();
// a 1×1 PNG, standing in for a payment screenshot
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64');

async function openShop(page: Page, extra: Record<string, unknown> = {}) {
  await page.goto('/?skipintro#/');
  await page.waitForFunction(() => !!localStorage.getItem('ai-demo-db-v1') && !!localStorage.getItem('ai-catalogue-v2'));
  await page.evaluate((x) => {
    const db = JSON.parse(localStorage.getItem('ai-demo-db-v1')!);
    db.checkout = { checkout_enabled: true, shipping_fee_minor: 15000, free_shipping_above_minor: null, ship_states: [], gst_registered: false, prices_include_tax: true, min_order_minor: 0,
      order_prefix: 'EL', reservation_minutes: 30, cod_enabled: true, cod_max_order_minor: null, upi_enabled: true, upi_id: 'shop@okhdfcbank', upi_payee_name: 'Test Jewels', ...x };
    const id = db.products.find((p: { legacy_id: string }) => p.legacy_id === 'er-tara-drops').id;
    db.inventory[id] = { on_hand: 5, reserved: 0, damaged: 0 };
    localStorage.setItem('ai-demo-db-v1', JSON.stringify(db));
    localStorage.setItem('ai-bag-v1', JSON.stringify([{ kind: 'item', productId: 'er-tara-drops', quantity: 1 }]));
  }, extra);
}
async function checkoutAsGuest(page: Page, method: 'upi_manual' | 'cod') {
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
  await page.getByTestId(`pay-${method}`).check();
  await page.getByTestId('place-order').click();
  await expect(page.getByTestId('order-page')).toBeVisible();
  return page.url();
}
async function owner(page: Page, who: 'owner' | 'stock' = 'owner') {
  await page.goto('/#/admin');
  await page.getByLabel('Email').fill(who === 'owner' ? 'owner@demo.aurum' : 'stock@demo.aurum');
  await page.getByLabel('Password').fill(who === 'owner' ? 'Owner#2026' : 'Stock#2026');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'Orders', exact: true }).click();
  await page.getByTestId('orders-table').getByRole('button').first().click();
  await expect(page.getByTestId('order-detail')).toBeVisible();
}

test('UPI: the shopper sees how to pay and sends details; the order waits for the owner', async ({ page }) => {
  await openShop(page);
  const url = await checkoutAsGuest(page, 'upi_manual');
  await expect(page.getByTestId('upi-id')).toHaveText('shop@okhdfcbank');
  await expect(page.getByTestId('upi-qr')).toBeVisible();
  await page.getByTestId('upi-pay').screenshot({ path: `screenshots/upi-pay-${page.viewportSize()!.width}.png` });
  const href = await page.getByTestId('upi-link').getAttribute('href');
  expect(href).toMatch(/^upi:\/\/pay\?pa=shop%40okhdfcbank&pn=Test%20Jewels&am=\d+\.\d\d&cu=INR&tn=Order%20EL-\d{4}-000001$/);
  await page.getByTestId('send-payment').click();
  await expect(page.getByText(/Enter the UPI reference/)).toBeVisible();
  await page.getByLabel('UPI transaction reference (UTR)').fill('412345678901');
  await page.locator('input[type=file]').setInputFiles({ name: 'paid.png', mimeType: 'image/png', buffer: PNG });
  await page.getByTestId('send-payment').click();
  await expect(page.getByTestId('payment-box')).toContainText('The store is checking its account');
  await expect(page.getByTestId('order-page').locator('header')).toContainText('Waiting for payment');
  expect(url).toMatch(/#\/order\//);
  await page.screenshot({ path: `screenshots/upi-sent-${page.viewportSize()!.width}.png`, fullPage: true });
});

test('UPI: only the owner marks it paid, after ticking that the money is in the account', async ({ page, viewport }) => {
  test.skip((viewport?.width ?? 1440) < 1000, 'admin runs on desktop');
  test.setTimeout(90_000);
  await openShop(page);
  const url = await checkoutAsGuest(page, 'upi_manual');
  await page.getByLabel('UPI transaction reference (UTR)').fill('412345678901');
  await page.locator('input[type=file]').setInputFiles({ name: 'paid.png', mimeType: 'image/png', buffer: PNG });
  await page.getByTestId('send-payment').click();
  await expect(page.getByTestId('payment-box')).toBeVisible();

  await owner(page, 'stock');
  await expect(page.getByTestId('payment-panel')).toContainText('Only the owner marks orders as paid');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /sign out/i }).click();

  await owner(page);
  const panel = page.getByTestId('payment-panel');
  await expect(panel).toContainText('412345678901');
  await panel.getByRole('button', { name: /show the customer’s screenshot/i }).click();
  await expect(panel.getByRole('img', { name: /payment screenshot/i })).toBeVisible();
  await panel.getByRole('button', { name: 'Mark paid' }).click();
  await expect(panel.getByText('Tick this only after you have seen the money in your account')).toBeVisible();
  await panel.getByTestId('checked-account').check();
  await panel.getByRole('button', { name: 'Mark paid' }).click();
  await expectToast(page, 'marked paid');
  await expect(panel).toContainText('Paid');

  await page.goto(url);
  await expect(page.getByTestId('payment-box')).toContainText('Paid');
  await expect(page.getByTestId('order-page').locator('header')).toContainText('Confirmed');
});

test('UPI: wrong details go back to the shopper with the reason', async ({ page, viewport }) => {
  test.skip((viewport?.width ?? 1440) < 1000, 'admin runs on desktop');
  test.setTimeout(90_000);
  await openShop(page);
  const url = await checkoutAsGuest(page, 'upi_manual');
  await page.getByLabel('UPI transaction reference (UTR)').fill('WRONG12345');
  await page.getByTestId('send-payment').click();
  await expect(page.getByTestId('payment-box')).toBeVisible();
  await owner(page);
  await page.getByLabel('Payment not found? Reason for the customer').fill('No payment with this reference in our account');
  await page.getByRole('button', { name: 'Send back to the customer' }).click();
  await expectToast(page, 'Sent back to the customer');
  await page.goto(url);
  await expect(page.getByTestId('upi-pay')).toContainText('No payment with this reference in our account');
  await expect(page.getByTestId('send-payment')).toBeVisible();
});

test('cash on delivery: confirmed at once; the cash is recorded only after delivery', async ({ page, viewport }) => {
  test.setTimeout(90_000);
  await openShop(page);
  await checkoutAsGuest(page, 'cod');
  await expect(page.getByTestId('payment-box')).toContainText('Cash on delivery');
  await expect(page.getByTestId('order-page').locator('header')).toContainText('Confirmed');
  test.skip((viewport?.width ?? 1440) < 1000, 'admin runs on desktop');
  await owner(page);
  const panel = page.getByTestId('payment-panel');
  await expect(panel.getByRole('button', { name: 'Record cash received' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Mark packed' }).click();
  await page.getByTestId('ship-form').getByLabel('Courier').selectOption({ label: 'India Post' });
  await page.getByLabel('Tracking number (AWB)').fill('EE123456789IN');
  await page.getByTestId('ship-save').click();
  await page.getByRole('button', { name: 'Mark delivered' }).click();
  await expect(page.getByRole('button', { name: 'Mark delivered' })).toHaveCount(0);
  await panel.getByTestId('checked-account').check();
  await panel.getByRole('button', { name: 'Record cash received' }).click();
  await expectToast(page, 'marked paid');
});

test('cash on delivery is offered only up to the owner’s limit', async ({ page }) => {
  await openShop(page, { cod_max_order_minor: 100 });
  await page.goto('/#/checkout');
  await expect(page.getByTestId('pay-cod')).toBeDisabled();
  await expect(page.getByText(/Not available for orders above/)).toBeVisible();
  await expect(page.getByTestId('pay-upi_manual')).toBeChecked();
});

