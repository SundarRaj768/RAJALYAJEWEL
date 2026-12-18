import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

/** Phase 4.7a: coupons created by the owner, applied at checkout by the backend's rules. */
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

test('the owner creates a code; the shopper saves at checkout and the order keeps the discount', async ({ page, viewport }) => {
  test.skip((viewport?.width ?? 1440) < 1000, 'admin runs on desktop');
  test.setTimeout(90_000);
  await page.goto('/?skipintro#/');
  await page.waitForFunction(() => !!localStorage.getItem('ai-demo-db-v1') && !!localStorage.getItem('ai-catalogue-v2'));
  await page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('ai-demo-db-v1')!);
    db.checkout = { checkout_enabled: true, shipping_fee_minor: 15000, free_shipping_above_minor: null, ship_states: [], gst_registered: false, prices_include_tax: true, min_order_minor: 0,
      order_prefix: 'EL', reservation_minutes: 30, cod_enabled: true, cod_max_order_minor: null, upi_enabled: false, upi_id: null, upi_payee_name: null, site_url: null };
    localStorage.setItem('ai-demo-db-v1', JSON.stringify(db));
    localStorage.setItem('ai-bag-v1', JSON.stringify([{ kind: 'item', productId: 'er-tara-drops', quantity: 1 }]));
  });
  await page.goto('/#/admin');
  await page.getByLabel('Email').fill('owner@demo.aurum');
  await page.getByLabel('Password').fill('Owner#2026');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'Coupons', exact: true }).click();
  await page.getByRole('button', { name: 'New coupon' }).click();
  const form = page.getByTestId('coupon-form');
  await form.getByLabel('Code', { exact: true }).fill('festive10');
  await form.getByLabel('Percentage (1–90)').fill('95');
  await page.getByRole('button', { name: 'Save coupon' }).click();
  await expect(form.getByText('Up to 90%')).toBeVisible();
  await form.getByLabel('Percentage (1–90)').fill('10');
  await page.getByRole('button', { name: 'Save coupon' }).click();
  await expectToast(page, 'Coupon saved');
  await expect(page.getByTestId('coupon-table')).toContainText('FESTIVE10');

  await page.goto('/#/checkout');
  const subtotal = Number((await page.getByTestId('quote-subtotal').textContent())!.replace(/[^\d]/g, ''));
  await page.getByLabel('Have a code?').fill('nosuch');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(page.getByTestId('coupon-problem')).toHaveText('This code is not valid.');
  await page.getByTestId('coupon-box').getByRole('button', { name: 'Remove' }).click();
  await page.getByLabel('Have a code?').fill('festive10');
  await page.getByRole('button', { name: 'Apply' }).click();
  const discount = Math.floor(subtotal / 10);
  await expect(page.getByTestId('quote-discount')).toHaveText(`−₹${discount.toLocaleString('en-IN')}`);
  await expect(page.getByTestId('quote-total')).toHaveText(`₹${(subtotal - discount + 150).toLocaleString('en-IN')}`);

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
  await expect(page.getByTestId('order-page')).toContainText('Discount (FESTIVE10)');
  await expect(page.getByTestId('order-total')).toHaveText(`₹${(subtotal - discount + 150).toLocaleString('en-IN')}`);
});
