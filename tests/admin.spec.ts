import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

/**
 * Admin portal flows against the in-browser demo backend.
 * The same rules are enforced in PostgreSQL (see supabase/tests/policies.test.ts).
 */
test.skip(({ viewport }) => (viewport?.width ?? 1440) < 1000, 'admin flows run on desktop; mobile login is checked separately');

const ACCOUNTS = {
  owner: ['owner@demo.aurum', 'Owner#2026'],
  products: ['products@demo.aurum', 'Products#2026'],
  stock: ['stock@demo.aurum', 'Stock#2026'],
  viewer: ['viewer@demo.aurum', 'Viewer#2026'],
} as const;

function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

async function fresh(page: Page) {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('__fresh')) {
      localStorage.clear();
      sessionStorage.setItem('__fresh', '1');
    }
    sessionStorage.setItem('ai-intro-seen', '1');
  });
}

async function signIn(page: Page, who: keyof typeof ACCOUNTS) {
  await page.goto('/#/admin');
  await page.getByLabel('Email').fill(ACCOUNTS[who][0]);
  await page.getByLabel('Password').fill(ACCOUNTS[who][1]);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
}

/** Names the public website receives (read from the site's catalogue cache after it loads). */
async function publicNames(page: Page) {
  await page.goto('/?skipintro#/');
  await page.waitForFunction(() => !!localStorage.getItem('ai-catalogue-v2'));
  await page.waitForTimeout(400);
  return page.evaluate(() => (JSON.parse(localStorage.getItem('ai-catalogue-v2')!).products as { name: string }[]).map((p) => p.name));
}

async function toast(page: Page) {
  const t = page.getByTestId('toast').last();
  await t.waitFor();
  return t.innerText();
}

test.beforeEach(async ({ page }) => fresh(page));

test('sign-in rejects a wrong password and there is no sign-up', async ({ page }) => {
  await page.goto('/#/admin');
  await page.getByLabel('Email').fill('owner@demo.aurum');
  await page.getByLabel('Password').fill('wrong-password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByText(/sign up|register|create account/i)).toHaveCount(0);
});

test('owner dashboard shows real catalogue numbers and no sales figures', async ({ page }) => {
  const errors = watchErrors(page);
  await signIn(page, 'owner');
  await expect(page.getByText('Total products')).toBeVisible();
  await expect(page.locator('main').getByText(/revenue|sales today/i)).toHaveCount(1); // only the "not tracked" note
  // the front page: what needs doing, small-icon shortcuts, and the latest orders (no money totals)
  await expect(page.getByTestId('dash-todo')).toBeVisible();
  await expect(page.getByTestId('dash-quick').getByRole('link', { name: 'Add product' })).toBeVisible();
  await expect(page.locator('main').getByText(/₹/)).toHaveCount(0);
  await expect(page.getByText('Sales and revenue are not tracked yet')).toBeVisible();
  for (const s of ['Products', 'Inventory', 'Users & roles', 'Audit log', 'Branding & theme']) await expect(page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: s, exact: true })).toBeVisible();
  await page.screenshot({ path: 'screenshots/admin-dashboard.png' });
  expect(errors).toEqual([]);
});

test('viewer is read-only and cannot open owner pages', async ({ page }) => {
  await signIn(page, 'viewer');
  await expect(page.getByRole('link', { name: 'Users & roles' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Audit log' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Add product' })).toHaveCount(0);
  await page.goto('/#/admin/users');
  await expect(page.getByRole('heading', { name: 'Not available' })).toBeVisible();
  await page.goto('/#/admin/products');
  await page.getByTestId('product-row').first().getByRole('link').click();
  await expect(page.getByLabel('Product name')).not.toHaveValue('');
  await expect(page.getByText('Your role can view products but not change them.')).toBeVisible();
  await expect(page.getByLabel('Product name')).toBeDisabled();
  await expect(page.getByText('Purchase cost')).toHaveCount(0);
});

test('product manager creates a draft, publishes it, and archives it', async ({ page }) => {
  const errors = watchErrors(page);
  await signIn(page, 'products');
  await page.getByRole('button', { name: 'Add product' }).click();
  await page.getByLabel('Product name').fill('Meenakshi Test Anklet');
  await page.getByLabel('SKU').fill('ai-an-0901');
  await expect(page.getByLabel('URL slug')).toHaveValue('meenakshi-test-anklet');
  await page.getByLabel('Category').selectOption({ label: 'Anklets' });
  await page.getByLabel('Selling price (₹)').fill('4500');
  await page.getByLabel('MRP (₹)').fill('5000');
  await expect(page.getByLabel('Discount %')).toHaveValue('10');
  await page.getByLabel('Purchase cost (₹) — internal').fill('2100');
  await page.getByPlaceholder('https://… photo link').fill('images/products/bc-tara-tennis-detail.webp');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('button', { name: 'Create product' }).click();
  expect(await toast(page)).toContain('Product created');
  await expect(page.getByLabel('SKU')).toHaveValue('AI-AN-0901');

  // a draft never reaches the website
  let names = await publicNames(page);
  expect(names).not.toContain('Meenakshi Test Anklet');

  await page.goto('/#/admin/products');
  await page.getByPlaceholder('Search name, SKU or material').fill('Meenakshi');
  await expect(page.getByTestId('product-row')).toHaveCount(1);
  await page.getByTestId('product-row').getByRole('link').click();
  await page.getByRole('button', { name: 'Publish' }).click();
  expect(await toast(page)).toContain('published');
  names = await publicNames(page);
  expect(names).toContain('Meenakshi Test Anklet');
  // cost never leaves the admin
  const raw = await page.evaluate(() => localStorage.getItem('ai-catalogue-v2')!);
  expect(raw).not.toContain('purchase_cost');

  await page.goto('/#/admin/products');
  await page.getByPlaceholder('Search name, SKU or material').fill('Meenakshi');
  await expect(page.getByTestId('product-row')).toHaveCount(1);
  await page.getByTestId('product-row').getByRole('link').click();
  await page.getByRole('button', { name: 'Archive' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Archive' }).click();
  expect(await toast(page)).toContain('archived');
  names = await publicNames(page);
  expect(names).not.toContain('Meenakshi Test Anklet');
  expect(errors).toEqual([]);
});

test('an empty SKU is made from the category: the editor shows it first, and the next one counts on', async ({ page }) => {
  await signIn(page, 'products');
  for (const [name, expected] of [['Auto Sku Bangle One', 'BANG-001'], ['Auto Sku Bangle Two', 'BANG-002']] as const) {
    await page.goto('/#/admin/products/new');
    await page.getByLabel('Product name').fill(name);
    await page.getByLabel('Category').selectOption({ label: 'Bangles' });
    await expect(page.getByLabel('SKU')).toHaveAttribute('placeholder', `${expected} (automatic)`);
    await page.getByLabel('Selling price (₹)').fill('4500');
    await page.getByRole('button', { name: 'Create product' }).click();
    expect(await toast(page)).toContain('Product created');
    await expect(page.getByLabel('SKU')).toHaveValue(expected);
  }
});

test('publishing needs a main photo and prices are validated', async ({ page }) => {
  await signIn(page, 'products');
  await page.goto('/#/admin/products/new');
  await page.getByLabel('Product name').fill('No Photo Ring');
  await page.getByLabel('SKU').fill('AI-RG-0999');
  await page.getByLabel('Selling price (₹)').fill('9000');
  await page.getByLabel('MRP (₹)').fill('8000');
  await page.getByLabel('Status').selectOption('active');
  await page.getByRole('button', { name: 'Create product' }).click();
  await expect(page.getByText('Add a main photo before publishing')).toBeVisible();
  await expect(page.getByText('MRP must be at least the selling price')).toBeVisible();
  await page.screenshot({ path: 'screenshots/admin-validation.png' });
});

test('inventory manager records stock and cannot go below zero', async ({ page }) => {
  await signIn(page, 'stock');
  await expect(page.getByRole('button', { name: 'Add product' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Inventory', exact: true }).click();
  const row = page.getByTestId('inventory-row').filter({ hasText: 'Gajalakshmi Bridal Set' });
  await expect(row).toContainText('Low stock');
  await row.getByRole('button', { name: 'Adjust' }).click();
  await page.getByRole('dialog').getByLabel('Quantity').fill('5');
  await page.getByRole('dialog').getByRole('button', { name: 'Save movement' }).click();
  expect(await toast(page)).toContain('Stock updated');
  await expect(row).toContainText('In stock');
  await expect(page.getByTestId('txn-row').first()).toContainText('+5');

  await row.getByRole('button', { name: 'Adjust' }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Movement').selectOption('damaged');
  await dlg.getByLabel('Quantity').fill('50');
  await dlg.getByLabel('Reason (required)').fill('Dropped in transit');
  await dlg.getByRole('button', { name: 'Save movement' }).click();
  await expect(dlg.getByRole('alert')).toContainText('Not enough stock');
  await page.screenshot({ path: 'screenshots/admin-inventory.png' });

  // reducing: "Reduce stock", just the number (phone keypads have no minus), a one-tap reason
  await dlg.getByRole('button', { name: 'Cancel' }).click();
  await row.getByRole('button', { name: 'Adjust' }).click();
  await dlg.getByRole('button', { name: '− Reduce stock' }).click();
  // typing digit by digit keeps the focus in the box (it used to jump away after every key)
  const box = dlg.getByLabel('How many to take off');
  await box.fill('');
  await box.click();
  await box.pressSequentially('200', { delay: 80 });
  await expect(box).toHaveValue('200');
  await expect(box).toBeFocused();
  await box.fill('1');
  await dlg.getByRole('button', { name: 'Save movement' }).click();
  await expect(dlg.getByRole('alert')).toContainText('reason');
  await dlg.getByTestId('reason-chips').getByRole('button', { name: 'Sold in the shop' }).click();
  await dlg.getByRole('button', { name: 'Save movement' }).click();
  expect(await toast(page)).toContain('Stock updated');
  await expect(page.getByTestId('txn-row').first()).toContainText('-1');

  // a pasted minus number still works: it becomes a reduction
  await row.getByRole('button', { name: 'Adjust' }).click();
  await dlg.getByLabel('Quantity').fill('-1');
  await dlg.getByTestId('reason-chips').getByRole('button', { name: 'Typing mistake' }).click();
  await dlg.getByRole('button', { name: 'Save movement' }).click();
  expect(await toast(page)).toContain('Stock updated');
  await expect(page.getByTestId('txn-row').first()).toContainText('-1');
});

test('owner changes the theme and the website follows', async ({ page }) => {
  await signIn(page, 'owner');
  await page.getByRole('link', { name: 'Branding & theme' }).click();
  await page.getByTestId('preset-mint-pearl').click();
  await page.getByLabel('Name shown on the website').fill('Rajalya Jewel Chennai');
  await page.getByRole('button', { name: 'Save & publish' }).click();
  expect(await toast(page)).toContain('Saved');
  await page.screenshot({ path: 'screenshots/admin-branding.png' });

  await page.goto('/?skipintro#/');
  // Mint Pearl accent (src/theme/presets.ts); the default Blush Pearl accent is #d9849f
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--t-gold').trim())).toBe('#5fae96');
  await expect(page.locator('header').getByText('Rajalya Jewel Chennai')).toBeVisible();
});

test('owner manages categories, collections, users and sees the audit trail', async ({ page }) => {
  await signIn(page, 'owner');
  await page.getByRole('link', { name: 'Categories', exact: true }).click();
  await page.getByRole('button', { name: 'Add category' }).click();
  await page.getByRole('dialog').getByLabel('Name').fill('Nose Pins');
  await expect(page.getByRole('dialog').getByLabel('Slug')).toHaveValue('nose-pins');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  expect(await toast(page)).toContain('Category added');
  await expect(page.getByRole('cell', { name: 'Nose Pins', exact: true })).toBeVisible();

  // a category with products cannot be deleted
  await page.getByRole('button', { name: 'Delete Necklaces' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  expect(await toast(page)).toMatch(/product/i);

  await page.getByRole('link', { name: 'Users & roles' }).click();
  await page.getByRole('combobox', { name: 'Role for viewer@demo.aurum' }).selectOption('inventory_manager');
  expect(await toast(page)).toContain('Role updated');

  await page.getByRole('link', { name: 'Audit log' }).click();
  await expect(page.getByTestId('audit-row').first()).toContainText('user.role_update');
  await expect(page.getByText('product_categories.insert')).toBeVisible();
  await page.screenshot({ path: 'screenshots/admin-audit.png' });
});

test('dark admin theme and collapsed sidebar are remembered', async ({ page }) => {
  await signIn(page, 'owner');
  await page.getByRole('button', { name: 'Use dark theme' }).click();
  await page.getByRole('button', { name: 'Collapse sidebar' }).click();
  await page.reload();
  await expect(page.locator('.admin-root')).toHaveAttribute('data-mode', 'dark');
  await expect(page.getByRole('button', { name: 'Expand sidebar' })).toBeVisible();
  await page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'Products', exact: true }).click();
  await expect(page.getByTestId('product-row').first()).toBeVisible();
  await page.screenshot({ path: 'screenshots/admin-dark.png' });
});

test('a password-reset link lets staff set a new password', async ({ page }) => {
  await signIn(page, 'viewer');
  await page.goto('/?reset=1#/admin');
  await page.getByLabel('New password', { exact: true }).fill('short');
  await page.getByRole('button', { name: 'Save password' }).click();
  await expect(page.getByRole('alert')).toContainText('10 characters');
  await page.getByLabel('New password', { exact: true }).fill('Pearl-and-gold-77');
  await page.getByLabel('Repeat new password').fill('Pearl-and-gold-77');
  await page.getByRole('button', { name: 'Save password' }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.getByLabel('Email').fill('viewer@demo.aurum');
  await page.getByLabel('Password').fill('Pearl-and-gold-77');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
});
