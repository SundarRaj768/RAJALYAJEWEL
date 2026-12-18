import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { TRYON_ON } from './helpers/features.ts';

/** Phase 4.1: customer accounts on the demo backend (the same rules run in PostgreSQL: supabase/tests/customers.test.ts). */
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

async function register(page: Page, email = 'asha@example.com') {
  await page.goto('/#/account');
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.getByLabel('Full name').fill('Asha Krishnan');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Mobile number (optional)').fill('+91 98765 43210');
  await page.getByLabel('Password').fill('short');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('alert')).toContainText('10 characters');
  await page.getByLabel('Password').fill('Jasmine-and-gold-9');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('Signed in as')).toBeVisible();
}

test('guest wishlist and saved look move into a new account', async ({ page }) => {
  const errors = watchErrors(page);
  // as a guest, save a favourite on the site
  await page.goto('/?skipintro#/product/nk-kamala-pendant');
  await page.getByTestId('product-detail').getByRole('button', { name: /add kamala lakshmi pendant necklace to wishlist/i }).click();
  await expect(page.getByTestId('wishlist-count')).toHaveText('1');
  // and a saved look (written the way the studio stores it)
  await page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('ai-look-v1') ?? '{"state":{},"version":1}');
    raw.state.saved = [{ id: 'look-test', name: 'Temple evening', look: { necklace: 'nk-kamala-pendant', earrings: 'er-kamala-jhumka' }, createdAt: Date.now() }];
    localStorage.setItem('ai-look-v1', JSON.stringify(raw));
  });
  await page.reload();
  await register(page);
  await page.getByRole('link', { name: 'Wishlist' }).click();
  await expect(page.getByTestId('account-wishlist')).toContainText('Kamala Lakshmi Pendant Necklace');
  if (TRYON_ON) {
    await page.getByRole('link', { name: 'Saved looks' }).click();
    await expect(page.getByTestId('account-looks')).toContainText('Temple evening');
  } else {
    // the product-first shop has no styled looks to show
    await expect(page.getByRole('link', { name: 'Saved looks' })).toHaveCount(0);
  }
  await expect(page.getByTestId('sync-saved')).toBeVisible();
  // the account keeps them: sign out, clear this browser's lists, sign back in
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.evaluate(() => {
    localStorage.removeItem('ai-favourites-v1');
    localStorage.removeItem('ai-look-v1');
  });
  await page.reload();
  await page.getByLabel('Email').fill('asha@example.com');
  await page.getByLabel('Password').fill('Jasmine-and-gold-9');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('link', { name: 'Wishlist' }).click();
  await expect(page.getByTestId('account-wishlist')).toContainText('Kamala Lakshmi Pendant Necklace');
  if (TRYON_ON) {
    await page.getByRole('link', { name: 'Saved looks' }).click();
    await expect(page.getByTestId('account-looks')).toContainText('Temple evening');
  }
  expect(errors).toEqual([]);
});

test('profile, addresses, preferences and privacy', async ({ page }) => {
  await register(page, 'ravi@example.com');
  await page.getByLabel('Full name').fill('Ravi Shankar');
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expectToast(page, 'Profile saved');

  await page.getByRole('link', { name: 'Addresses' }).click();
  await page.getByRole('button', { name: 'Add address' }).click();
  const d = page.getByRole('dialog');
  await d.getByLabel('Full name').fill('Ravi Shankar');
  await d.getByLabel('Mobile number').fill('9876543210');
  await d.getByLabel('PIN code').fill('012');
  await d.getByLabel('Address line 1').fill('14 Car Street');
  await d.getByLabel('City / town').fill('Madurai');
  await d.getByRole('button', { name: 'Save address' }).click();
  await expect(d.getByText('Enter a 6-digit PIN code')).toBeVisible();
  await d.getByLabel('PIN code').fill('625001');
  await d.getByRole('button', { name: 'Save address' }).click();
  await expectToast(page, 'Address saved');
  await expect(page.getByTestId('address-list')).toContainText('Default');
  await expect(page.getByTestId('address-list')).toContainText('Madurai, Tamil Nadu 625001');

  await page.getByRole('link', { name: 'Notifications' }).click();
  await expect(page.getByRole('switch', { name: 'Offers and new collections by email' })).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByRole('switch', { name: 'Order updates by email' })).toHaveAttribute('aria-checked', 'true');

  await page.getByRole('link', { name: 'Privacy' }).click();
  await page.getByRole('button', { name: 'Show my data' }).click();
  await expect(page.getByTestId('my-data')).toContainText('625001');
  await expect(page.getByTestId('my-data')).not.toContainText('Jasmine');
  // the demo never keeps the password itself in browser storage
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('Jasmine-and-gold-9');
  await page.getByRole('button', { name: 'Request deletion' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Request deletion' }).click();
  await expectToast(page, 'Request sent');
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.screenshot({ path: 'screenshots/account-privacy.png' });
});

test('a customer account cannot open the admin', async ({ page }) => {
  await register(page, 'meena@example.com');
  await page.goto('/#/admin');
  await expect(page.getByRole('heading', { name: 'Store admin' })).toBeVisible();
  await page.getByLabel('Email').fill('meena@example.com');
  await page.getByLabel('Password').fill('Jasmine-and-gold-9');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
});

test('account pages fit a phone', async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 1440) >= 1000, 'phone layout only');
  await register(page, 'phone@example.com');
  await page.getByRole('link', { name: 'Addresses' }).click();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  // nothing pushed sideways inside the page either
  for (const sel of ['main', 'nav[aria-label="Account"]']) {
    const box = (await page.locator(sel).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1);
  }
  expect(await page.evaluate(() => window.scrollX)).toBe(0);
  await page.screenshot({ path: `screenshots/account-phone-${page.viewportSize()!.width}.png` });
});

test('details given once are still there after signing out, reloading and signing back in, and checkout uses them', async ({ page }) => {
  const errors = watchErrors(page);
  await register(page, 'kavya@example.com');
  // profile: name and mobile
  await page.getByLabel('Full name').fill('Kavya Ramesh');
  await page.getByLabel('Mobile number').first().fill('9840012345');
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expectToast(page, 'Profile saved');
  // an address
  await page.getByRole('link', { name: 'Addresses' }).click();
  await page.getByRole('button', { name: 'Add address' }).click();
  const d = page.getByRole('dialog');
  await d.getByLabel('Full name').fill('Kavya Ramesh');
  await d.getByLabel('Mobile number').fill('9840012345');
  await d.getByLabel('PIN code').fill('600017');
  await d.getByLabel('Address line 1').fill('8 Usman Road');
  await d.getByLabel('City / town').fill('Chennai');
  await d.getByRole('button', { name: 'Save address' }).click();
  await expectToast(page, 'Address saved');
  // a preference
  await page.getByRole('link', { name: 'Notifications' }).click();
  await page.getByRole('switch', { name: 'Offers and new collections by email' }).click();
  await expectToast(page, /saved/i);

  // leave: sign out and reload the page
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
  await expect(page.getByText('Kavya Ramesh')).toHaveCount(0);

  // come back: wrong password first, then the right one
  await page.getByLabel('Email').fill('kavya@example.com');
  await page.getByLabel('Password').fill('not-the-password-1');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).toContainText(/incorrect/i);
  await page.getByLabel('Password').fill('Jasmine-and-gold-9');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('navigation', { name: 'Account' })).toContainText('Kavya Ramesh');
  await page.getByRole('link', { name: 'Profile' }).click();
  await expect(page.getByLabel('Full name')).toHaveValue('Kavya Ramesh');
  await expect(page.getByLabel('Mobile number').first()).toHaveValue(/9840012345/);
  await page.getByRole('link', { name: 'Addresses' }).click();
  await expect(page.getByTestId('address-list')).toContainText('8 Usman Road');
  await expect(page.getByTestId('address-list')).toContainText('Chennai, Tamil Nadu 600017');
  await page.getByRole('link', { name: 'Notifications' }).click();
  await expect(page.getByRole('switch', { name: 'Offers and new collections by email' })).toHaveAttribute('aria-checked', 'true');

  // a reload keeps the session
  await page.reload();
  await expect(page.getByText('Signed in as')).toBeVisible();

  // checkout offers the saved address and the account's contact details
  await page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('ai-demo-db-v1')!);
    db.checkout = { ...(db.checkout ?? {}), checkout_enabled: true, cod_enabled: true, upi_enabled: false, shipping_fee_minor: 0, ship_states: [], min_order_minor: 0, order_prefix: 'EL', reservation_minutes: 30, gst_registered: false, prices_include_tax: true, free_shipping_above_minor: null, cod_max_order_minor: null };
    localStorage.setItem('ai-demo-db-v1', JSON.stringify(db));
    localStorage.setItem('ai-bag-v1', JSON.stringify([{ kind: 'item', productId: 'er-kamala-jhumka', quantity: 1 }]));
  });
  await page.goto('/#/checkout');
  await expect(page.getByText('kavya@example.com')).toBeVisible();
  await expect(page.getByText('8 Usman Road')).toBeVisible();
  expect(errors).toEqual([]);
});
