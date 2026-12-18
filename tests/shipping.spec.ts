import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

/** Phase 4.6: shipping with courier details, the store's own updates, and messages staff send themselves. */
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

async function placeCodOrder(page: Page) {
  await page.goto('/?skipintro#/');
  await page.waitForFunction(() => !!localStorage.getItem('ai-demo-db-v1') && !!localStorage.getItem('ai-catalogue-v2'));
  await page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('ai-demo-db-v1')!);
    db.checkout = { checkout_enabled: true, shipping_fee_minor: 15000, free_shipping_above_minor: null, ship_states: [], gst_registered: false, prices_include_tax: true, min_order_minor: 0,
      order_prefix: 'EL', reservation_minutes: 30, cod_enabled: true, cod_max_order_minor: null, upi_enabled: false, upi_id: null, upi_payee_name: null, site_url: 'https://shop.example' };
    const id = db.products.find((p: { legacy_id: string }) => p.legacy_id === 'er-tara-drops').id;
    db.inventory[id] = { on_hand: 5, reserved: 0, damaged: 0 };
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
  return page.url();
}
async function signIn(page: Page) {
  await page.goto('/#/admin');
  await page.getByLabel('Email').fill('owner@demo.aurum');
  await page.getByLabel('Password').fill('Owner#2026');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
}

test('ship with a courier: the customer sees the tracking number, the courier link and the store’s updates', async ({ page, viewport }) => {
  test.skip((viewport?.width ?? 1440) < 1000, 'admin runs on desktop');
  test.setTimeout(90_000);
  const url = await placeCodOrder(page);
  await signIn(page);
  // the owner adds the courier's real tracking page
  await page.getByRole('link', { name: 'Checkout', exact: true }).click();
  const couriers = page.getByTestId('courier-list');
  await couriers.locator('li', { hasText: 'Blue Dart' }).getByRole('button', { name: 'Edit' }).click();
  await page.getByLabel('Tracking page (optional)').fill('http://track.example/{awb}');
  await page.getByRole('button', { name: 'Save courier' }).click();
  await expect(page.getByText(/https tracking address/).first()).toBeVisible();
  await page.getByLabel('Tracking page (optional)').fill('https://track.example/awb/{awb}');
  await page.getByRole('button', { name: 'Save courier' }).click();
  await expectToast(page, 'Courier saved');

  await page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'Orders', exact: true }).click();
  await page.getByTestId('orders-table').getByRole('button').first().click();
  await page.getByRole('button', { name: 'Mark packed' }).click();
  const form = page.getByTestId('ship-form');
  await form.getByLabel('Courier').selectOption({ label: 'Blue Dart' });
  await page.getByTestId('ship-save').click();
  await expect(page.getByText('Enter the tracking number (AWB) from the courier receipt')).toBeVisible();
  await form.getByLabel('Tracking number (AWB)').fill('bd 1234 5678');
  await page.getByTestId('ship-save').click();
  await expectToast(page, 'Shipped');
  await page.getByLabel('Delivery update').selectOption('out_for_delivery');
  await page.getByLabel('Details (optional)').fill('Courier called the customer');
  await page.getByTestId('tracking-add').click();
  await expectToast(page, 'Update added');

  await page.goto(url);
  await expect(page.getByTestId('tracking-number')).toHaveText('BD12345678');
  await expect(page.getByTestId('tracking-link')).toHaveAttribute('href', 'https://track.example/awb/BD12345678');
  await expect(page.getByTestId('order-history')).toContainText('Out for delivery: Courier called the customer');
  await page.screenshot({ path: 'screenshots/order-shipped.png', fullPage: true });
});

test('messages wait for staff to send them from their own email or WhatsApp', async ({ page, viewport }) => {
  test.skip((viewport?.width ?? 1440) < 1000, 'admin runs on desktop');
  test.setTimeout(90_000);
  const url = await placeCodOrder(page);
  const token = url.split('/order/')[1];
  await signIn(page);
  await page.getByRole('link', { name: 'Customer messages' }).click();
  const list = page.getByTestId('messages-list');
  await expect(list.locator('li')).toHaveCount(1);
  await expect(list).toContainText('Order received');
  await list.getByRole('button', { name: 'Write message' }).click();
  await list.getByText('Preview message').click();
  const preview = list.getByTestId('msg-preview');
  await expect(preview).toContainText('Thank you for your order EL-');
  await expect(preview).toContainText(`https://shop.example/#/order/${token}`);
  await expect(preview).not.toContainText('Temple Street');
  expect(await list.getByTestId('msg-email').getAttribute('href')).toMatch(/^mailto:meena%40example\.com\?subject=/);
  expect(await list.getByTestId('msg-whatsapp').getAttribute('href')).toMatch(/^https:\/\/wa\.me\/919876543210\?text=/);
  await list.getByTestId('msg-done').click();
  await expectToast(page, 'Marked as sent');
  await expect(page.getByText('Nothing waiting')).toBeVisible();
});
