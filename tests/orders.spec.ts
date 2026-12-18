import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

/** Phase 4.3: placing orders, order pages, holding stock, and moving orders along in the admin (demo backend; same rules in PostgreSQL). */
function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}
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
const year = Number(new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', year: 'numeric' }).format(new Date()));

async function openShop(page: Page) {
  await page.goto('/?skipintro#/');
  await page.waitForFunction(() => !!localStorage.getItem('ai-demo-db-v1') && !!localStorage.getItem('ai-catalogue-v2'));
  await page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('ai-demo-db-v1')!);
    db.checkout = { checkout_enabled: true, shipping_fee_minor: 15000, free_shipping_above_minor: null, ship_states: [], gst_registered: false, prices_include_tax: true, min_order_minor: 0, order_prefix: 'EL', reservation_minutes: 30, cod_enabled: true, cod_max_order_minor: null, upi_enabled: true, upi_id: 'shop@okhdfcbank', upi_payee_name: 'Test Jewels' };
    const id = db.products.find((p: { legacy_id: string }) => p.legacy_id === 'nk-tara-riviera').id;
    db.inventory[id] = { on_hand: 5, reserved: 0, damaged: 0 };
    localStorage.setItem('ai-demo-db-v1', JSON.stringify(db));
    localStorage.setItem('ai-bag-v1', JSON.stringify([{ kind: 'item', productId: 'nk-tara-riviera', quantity: 2 }]));
  });
}
const stockOf = (page: Page, legacy: string) => page.evaluate((l) => {
  const db = JSON.parse(localStorage.getItem('ai-demo-db-v1')!);
  return db.inventory[db.products.find((p: { legacy_id: string }) => p.legacy_id === l).id];
}, legacy);
async function fillGuest(page: Page) {
  await expect(page.getByText('Checking out as a guest.')).toBeVisible();
  await page.getByLabel('Full name').first().fill('Meena R');
  await page.getByLabel('Email').fill('meena@example.com');
  await page.getByLabel('Mobile number').first().fill('9876543210');
  await fillAddress(page, 1);
}
async function fillAddress(page: Page, nth: number) {
  await page.getByLabel('Full name').nth(nth).fill('Meena R');
  await page.getByLabel('Mobile number').nth(nth).fill('9876543210');
  await page.getByLabel('PIN code').fill('625001');
  await page.getByLabel('Address line 1').fill('12 Temple Street');
  await page.getByLabel('City / town').fill('Madurai');
}
async function staff(page: Page, who: 'owner' | 'stock' | 'viewer' | 'products') {
  const acc = { owner: ['owner@demo.aurum', 'Owner#2026'], stock: ['stock@demo.aurum', 'Stock#2026'], viewer: ['viewer@demo.aurum', 'Viewer#2026'], products: ['products@demo.aurum', 'Products#2026'] }[who];
  await page.goto('/#/admin');
  const out = page.getByRole('button', { name: /sign out/i });
  if (await out.isVisible().catch(() => false)) await out.click();
  await page.getByLabel('Email').fill(acc[0]);
  await page.getByLabel('Password').fill(acc[1]);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
}

test('a guest places an order: number, order page, bag emptied, pieces held', async ({ page }) => {
  const errors = watchErrors(page);
  await openShop(page);
  await page.goto('/#/checkout');
  await fillGuest(page);
  const total = await page.getByTestId('quote-total').textContent();
  await page.getByTestId('place-order').click();
  await expect(page.getByTestId('order-page')).toBeVisible();
  await expect(page.getByTestId('order-number')).toHaveText(`EL-${year}-000001`);
  await expect(page.getByTestId('order-page').locator('header')).toContainText('Waiting for payment');
  await expect(page.getByTestId('order-total')).toHaveText(total!);
  await expect(page.getByTestId('upi-pay')).toContainText('Your pieces are held');
  expect(page.url()).toMatch(/#\/order\/[0-9a-f]{48}$/);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('ai-bag-v1')!))).toEqual([]);
  expect(await stockOf(page, 'nk-tara-riviera')).toMatchObject({ on_hand: 5, reserved: 2 });
  // the order number alone does not open the order
  await page.goto(`/#/order/EL-${year}-000001`);
  await expect(page.getByRole('heading', { name: 'Order not found' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('if the total changes before ordering, nothing is ordered and the new total is shown', async ({ page }) => {
  await openShop(page);
  await page.goto('/#/checkout');
  await fillGuest(page);
  await expect(page.getByTestId('place-order')).toBeEnabled();
  await page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('ai-demo-db-v1')!);
    db.checkout.shipping_fee_minor = 25000;
    localStorage.setItem('ai-demo-db-v1', JSON.stringify(db));
  });
  await page.getByTestId('place-order').click();
  await expectToast(page, 'The total has changed');
  await expect(page.getByTestId('quote-shipping')).toHaveText('₹250');
  expect(await stockOf(page, 'nk-tara-riviera')).toMatchObject({ reserved: 0 });
  await page.getByTestId('place-order').click();
  await expect(page.getByTestId('order-page')).toBeVisible();
});

test('a signed-in customer finds the order in their account', async ({ page }) => {
  await openShop(page);
  await page.goto('/#/account');
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.getByLabel('Full name').fill('Kavya S');
  await page.getByLabel('Email').fill('kavya@example.com');
  await page.getByLabel('Password').fill('Jasmine-and-gold-9');
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.getByTestId('continue-checkout').click();
  await expect(page.getByTestId('checkout-signed-in')).toContainText('kavya@example.com');
  await expect(page.getByTestId('quote-total')).toBeVisible();
  await fillAddress(page, 0);
  await page.getByTestId('place-order').click();
  await expect(page.getByTestId('order-page')).toBeVisible();
  await page.goto('/#/account/orders');
  await expect(page.getByTestId('my-orders')).toContainText(`EL-${year}-000001`);
  await page.getByTestId('my-orders').getByRole('link').first().click();
  await expect(page.getByTestId('order-number')).toBeVisible();
  // the address was saved to the account
  await page.goto('/#/account/addresses');
  await expect(page.getByTestId('address-list')).toContainText('Madurai');
});

test('staff move orders along; cancelling needs a reason and gives the pieces back', async ({ page, viewport }) => {
  test.skip((viewport?.width ?? 1440) < 1000, 'admin runs on desktop');
  await openShop(page);
  await page.goto('/#/checkout');
  await fillGuest(page);
  await page.getByTestId('place-order').click();
  await expect(page.getByTestId('order-page')).toBeVisible();
  const orderUrl = page.url();

  // product managers do not see orders (they hold customers' addresses)
  await staff(page, 'products');
  await expect(page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'Orders', exact: true })).toHaveCount(0);
  // viewers can read but not act
  await staff(page, 'viewer');
  await page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'Orders', exact: true }).click();
  await page.getByTestId('orders-table').getByRole('button', { name: `EL-${year}-000001` }).click();
  await expect(page.getByTestId('order-detail')).toContainText('meena@example.com');
  await expect(page.getByRole('button', { name: 'Cancel order' })).toHaveCount(0);

  await staff(page, 'stock');
  await page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'Orders', exact: true }).click();
  await page.getByTestId('orders-table').getByRole('button', { name: `EL-${year}-000001` }).click();
  await page.getByRole('button', { name: 'Cancel order' }).click();
  await expect(page.getByText('Write the reason for cancelling')).toBeVisible();
  await page.getByLabel(/Note/).fill('Customer asked to cancel');
  await page.getByRole('button', { name: 'Cancel order' }).click();
  await expectToast(page, 'Cancelled');
  expect(await stockOf(page, 'nk-tara-riviera')).toMatchObject({ on_hand: 5, reserved: 0 });
  await page.screenshot({ path: 'screenshots/admin-order.png' });

  // the customer sees the cancellation and its reason
  await page.goto(orderUrl);
  await expect(page.getByTestId('order-history')).toContainText('Customer asked to cancel');
});

test('shipping takes the held pieces out of stock', async ({ page, viewport }) => {
  test.skip((viewport?.width ?? 1440) < 1000, 'admin runs on desktop');
  await openShop(page);
  await page.goto('/#/checkout');
  await fillGuest(page);
  await page.getByTestId('place-order').click();
  await expect(page.getByTestId('order-page')).toBeVisible();
  await staff(page, 'owner');
  await page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'Orders', exact: true }).click();
  await page.getByTestId('orders-table').getByRole('button', { name: `EL-${year}-000001` }).click();
  for (const step of ['Confirm order', 'Mark packed']) {
    await page.getByRole('button', { name: step }).click();
    await expect(page.getByRole('button', { name: step })).toHaveCount(0);
  }
  await page.getByTestId('ship-form').getByLabel('Courier').selectOption({ label: 'India Post' });
  await page.getByLabel('Tracking number (AWB)').fill('EE123456789IN');
  await page.getByTestId('ship-save').click();
  await expect(page.getByTestId('shipping-panel')).toContainText('EE123456789IN');
  expect(await stockOf(page, 'nk-tara-riviera')).toMatchObject({ on_hand: 3, reserved: 0 });
  await expect(page.getByRole('button', { name: 'Cancel order' })).toHaveCount(0);
});

test('order page fits a phone', async ({ page, viewport }) => {
  test.skip((viewport?.width ?? 1440) >= 1000, 'phone layout only');
  await openShop(page);
  await page.goto('/#/checkout');
  await fillGuest(page);
  await page.getByTestId('place-order').click();
  await expect(page.getByTestId('order-page')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: `screenshots/order-phone-${viewport!.width}.png`, fullPage: true });
});
