import { expect, test } from '@playwright/test';

/** Phase 4.7c: a verified buyer reviews a delivered piece; it appears only after the owner publishes it. */
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('__fresh')) {
      localStorage.clear();
      sessionStorage.setItem('__fresh', '1');
    }
    sessionStorage.setItem('ai-intro-seen', '1');
  });
});

test('verified buyer writes a review, the owner publishes it, shoppers see it', async ({ page, viewport }) => {
  test.skip((viewport?.width ?? 1440) < 1000, 'admin runs on desktop');
  test.setTimeout(120_000);
  await page.goto('/?skipintro#/');
  await page.waitForFunction(() => !!localStorage.getItem('ai-demo-db-v1') && !!localStorage.getItem('ai-catalogue-v2'));
  await page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('ai-demo-db-v1')!);
    db.checkout = { checkout_enabled: true, shipping_fee_minor: 15000, free_shipping_above_minor: null, ship_states: [], gst_registered: false, prices_include_tax: true, min_order_minor: 0,
      order_prefix: 'RJ', reservation_minutes: 30, cod_enabled: true, cod_max_order_minor: null, upi_enabled: false, upi_id: null, upi_payee_name: null, site_url: null };
    localStorage.setItem('ai-demo-db-v1', JSON.stringify(db));
  });

  // a shopper who has not bought it sees no stars and cannot review
  await page.goto('/?skipintro#/product/er-tara-drops');
  const reviews = page.getByTestId('product-detail').getByTestId('reviews');
  await expect(reviews.getByTestId('reviews-empty')).toBeVisible();
  await expect(reviews.getByText('Bought this piece?')).toBeVisible();

  // sign up and order it
  await page.goto('/#/account');
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.getByLabel('Full name').fill('Priya Sundar');
  await page.getByLabel('Email').fill('priya@example.com');
  await page.getByLabel('Password').fill('Jasmine-and-gold-9');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  await page.evaluate(() => localStorage.setItem('ai-bag-v1', JSON.stringify([{ kind: 'item', productId: 'er-tara-drops', quantity: 1 }])));
  await page.goto('/#/checkout');
  await page.getByLabel('Full name').last().fill('Priya Sundar');
  await page.getByLabel('Mobile number').last().fill('9876543210');
  await page.getByLabel('PIN code').fill('625001');
  await page.getByLabel('Address line 1').fill('12 Temple Street');
  await page.getByLabel('City / town').fill('Madurai');
  await page.getByTestId('pay-cod').check();
  await page.getByTestId('place-order').click();
  await expect(page.getByTestId('order-page')).toBeVisible();

  // not delivered yet
  await page.goto('/?skipintro#/product/er-tara-drops');
  await expect(reviews.getByText('once your order with it is delivered')).toBeVisible();
  // delivered (the delivery steps themselves are covered in the shipping tests)
  await page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('ai-demo-db-v1')!);
    db.orders[0].status = 'delivered';
    localStorage.setItem('ai-demo-db-v1', JSON.stringify(db));
  });
  await page.reload();
  await reviews.getByTestId('write-review').click();
  const form = reviews.getByTestId('review-form');
  await form.getByRole('button', { name: 'Send review' }).click();
  await expect(form.getByText('Choose 1 to 5 stars')).toBeVisible();
  await form.getByTestId('star-5').click();
  await expect(form.getByText('Absolutely love it')).toBeVisible();
  await form.getByLabel('Title (optional)').fill('Wore them at my sister’s wedding');
  await form.getByLabel('Your review').fill('The jhumkas are light and the finish is exactly as shown.');
  await form.getByRole('button', { name: 'Send review' }).click();
  await expect(reviews.getByTestId('review-sent')).toBeVisible();
  await expect(reviews.getByTestId('reviews-empty')).toBeVisible(); // still not public

  // the owner publishes it
  await page.goto('/#/admin');
  await page.getByLabel('Email').fill('owner@demo.aurum');
  await page.getByLabel('Password').fill('Owner#2026');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'Reviews', exact: true }).click();
  const item = page.getByTestId('admin-reviews').getByRole('listitem').first();
  await expect(item).toContainText('Priya S.');
  await item.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByTestId('toast').filter({ hasText: 'Review published' }).first()).toBeVisible();

  await page.goto('/?skipintro#/product/er-tara-drops');
  await reviews.getByTestId('reviews-summary').scrollIntoViewIfNeeded();
  await expect(reviews.getByTestId('reviews-average')).toHaveText('5.0');
  await expect(reviews.getByTestId('review-list')).toContainText('The jhumkas are light');
  await expect(reviews.getByTestId('review-list')).toContainText('Priya S. · verified buyer');
  await expect(reviews.getByTestId('review-list')).not.toContainText('priya@example.com');
});
