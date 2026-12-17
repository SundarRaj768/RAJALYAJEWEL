import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

/** Phase 4.2: bag → checkout with prices, stock and delivery worked out by the backend (demo here; the same rules run in PostgreSQL). */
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

/** Loads the site once (creates the demo database), then changes it the way the admin would. */
async function demoDb(page: Page, change: (db: Record<string, unknown>, ids: Record<string, string>) => void) {
  await page.goto('/?skipintro#/');
  await page.waitForFunction(() => !!localStorage.getItem('ai-demo-db-v1') && !!localStorage.getItem('ai-catalogue-v2'));
  await page.evaluate(([fn]) => {
    const db = JSON.parse(localStorage.getItem('ai-demo-db-v1')!);
    const ids = Object.fromEntries(db.products.map((p: { legacy_id: string; id: string }) => [p.legacy_id, p.id]));
    new Function('db', 'ids', fn)(db, ids);
    localStorage.setItem('ai-demo-db-v1', JSON.stringify(db));
  }, [`(${change.toString()})(db, ids)`]);
}
const OPEN = (db: Record<string, unknown>) => {
  db.checkout = { checkout_enabled: true, shipping_fee_minor: 15000, free_shipping_above_minor: null, ship_states: [], gst_registered: false, prices_include_tax: true, min_order_minor: 0 };
};
async function bagWith(page: Page, lines: unknown[]) {
  await page.evaluate((l) => localStorage.setItem('ai-bag-v1', JSON.stringify(l)), lines);
}
const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;

test('the bag opens checkout; with nothing set up, ordering stays closed and honest', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/?skipintro#/');
  await bagWith(page, [{ kind: 'item', productId: 'nk-kamala-pendant', quantity: 1 }]);
  await page.reload();
  await page.getByTestId('bag-button').click();
  await page.getByTestId('go-checkout').click();
  await expect(page.getByRole('heading', { name: 'Checkout' })).toBeVisible();
  await expect(page.getByTestId('quote-line')).toHaveCount(1);
  await expect(page.getByTestId('quote-shipping')).toHaveText('Set by the store');
  await expect(page.getByTestId('problem-ordering_closed')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Online ordering opens soon' })).toBeDisabled();
  await expect(page.getByTestId('quote-tax')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('owner settings drive delivery, free delivery and GST', async ({ page, viewport }) => {
  test.skip((viewport?.width ?? 1440) < 1000, 'admin runs on desktop');
  // the owner sets checkout up in the admin
  await page.goto('/#/admin');
  await page.getByLabel('Email').fill('owner@demo.aurum');
  await page.getByLabel('Password').fill('Owner#2026');
  await page.getByRole('button', { name: 'Sign in' }).click();
  const cheap = await page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('ai-demo-db-v1')!);
    return db.products.find((p: { legacy_id: string }) => p.legacy_id === 'er-tara-drops').price_minor / 100;
  });
  await page.getByRole('link', { name: 'Checkout', exact: true }).click();
  await page.getByRole('switch', { name: /open online ordering/i }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expectToast(page, 'Set the delivery charge first');
  await page.getByLabel('Delivery charge per order (₹)').fill('150');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expectToast(page, 'Turn on at least one way to pay first');
  await page.getByRole('switch', { name: 'Cash on delivery' }).click();
  await page.getByLabel('Free delivery from (₹)').fill(String(cheap * 2));
  await page.getByRole('switch', { name: /registered for GST/i }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expectToast(page, 'Checkout settings saved');

  await bagWith(page, [{ kind: 'item', productId: 'er-tara-drops', quantity: 1 }]);
  await page.goto('/#/checkout');
  await expect(page.getByTestId('quote-subtotal')).toHaveText(rupees(cheap));
  await expect(page.getByTestId('quote-shipping')).toHaveText('₹150');
  await expect(page.getByTestId('quote-total')).toHaveText(rupees(cheap + 150));
  await expect(page.getByTestId('quote-tax')).toBeVisible();
  await expect(page.getByText('Includes GST')).toBeVisible();
  // two of them reach the free-delivery amount
  await bagWith(page, [{ kind: 'item', productId: 'er-tara-drops', quantity: 2 }]);
  await page.reload();
  await expect(page.getByTestId('quote-shipping')).toHaveText('Free');
  await expect(page.getByTestId('quote-total')).toHaveText(rupees(cheap * 2));
  // a guest must fill in their details and a valid address
  await page.getByTestId('place-order').click();
  await expect(page.getByText('Enter a valid email')).toBeVisible();
  await expect(page.getByText('Enter a 6-digit PIN code')).toBeVisible();
  await page.screenshot({ path: 'screenshots/checkout-desktop.png', fullPage: true });
});

test('stock is checked by the backend and the shopper can fix the quantity', async ({ page }) => {
  await demoDb(page, (db, ids) => {
    db.checkout = { checkout_enabled: true, shipping_fee_minor: 15000, free_shipping_above_minor: null, ship_states: [], gst_registered: false, prices_include_tax: true, min_order_minor: 0 };
    (db.inventory as Record<string, { on_hand: number; reserved: number }>)[ids['rg-tara-solitaire']] = { on_hand: 2, reserved: 0, damaged: 0 } as never;
    (db.products as { id: string; made_to_order: boolean }[]).find((p) => p.id === ids['rg-tara-solitaire'])!.made_to_order = false;
  });
  await bagWith(page, [{ kind: 'item', productId: 'rg-tara-solitaire', quantity: 5 }]);
  await page.goto('/#/checkout');
  await expect(page.getByText('Only 2 available.')).toBeVisible();
  await expect(page.getByTestId('place-order')).toBeDisabled();
  await page.getByRole('button', { name: 'Use 2' }).click();
  await expect(page.getByText('Only 2 available.')).toHaveCount(0);
  await expect(page.getByTestId('place-order')).toBeEnabled();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('ai-bag-v1')!)[0].quantity)).toBe(2);
});

test('a price change after the bag was filled is pointed out, never charged silently', async ({ page }) => {
  await demoDb(page, OPEN);
  await bagWith(page, [{ kind: 'item', productId: 'nk-tara-riviera', quantity: 1 }]);
  // the store changes the price while the shopper still sees the old one
  await page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('ai-demo-db-v1')!);
    const p = db.products.find((x: { legacy_id: string }) => x.legacy_id === 'nk-tara-riviera');
    p.price_minor += 50000;
    p.mrp_minor = null;
    p.promo_price_minor = null;
    localStorage.setItem('ai-demo-db-v1', JSON.stringify(db));
  });
  await page.goto('/#/checkout');
  await expect(page.getByText('The price has changed since you added it.')).toBeVisible();
  await expect(page.getByTestId('place-order')).toBeDisabled();
  await page.getByRole('button', { name: 'Use today’s prices' }).click();
  await expectToast(page, 'Updated to today’s prices');
  await expect(page.getByText('The price has changed since you added it.')).toHaveCount(0);
  await expect(page.getByTestId('place-order')).toBeEnabled();
});

test('a complete look is priced piece by piece', async ({ page }) => {
  await demoDb(page, OPEN);
  await bagWith(page, [{ kind: 'look', id: 'look:er-kamala-jhumka+nk-kamala-pendant', name: 'Temple', productIds: ['nk-kamala-pendant', 'er-kamala-jhumka'], quantity: 1 }, { kind: 'item', productId: 'nk-kamala-pendant', quantity: 1 }]);
  await page.goto('/#/checkout');
  await expect(page.getByTestId('quote-line')).toHaveCount(2);
  await expect(page.getByTestId('quote-line').first()).toContainText('2 ×');
});

test('checkout fits a phone', async ({ page, viewport }) => {
  test.skip((viewport?.width ?? 1440) >= 1000, 'phone layout only');
  await demoDb(page, OPEN);
  await bagWith(page, [{ kind: 'item', productId: 'nk-kamala-pendant', quantity: 1 }]);
  await page.goto('/#/checkout');
  await expect(page.getByTestId('quote-total')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  const box = (await page.getByTestId('order-summary').boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(viewport!.width + 1);
  await page.screenshot({ path: `screenshots/checkout-phone-${viewport!.width}.png`, fullPage: true });
});
