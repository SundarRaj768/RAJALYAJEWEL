import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

/** Free WhatsApp click-to-chat: hidden until the store publishes a real number; links carry no personal details. */
async function open(page: Page, number: string | null) {
  await page.goto('/?skipintro#/');
  await page.waitForFunction(() => !!localStorage.getItem('ai-demo-db-v1'));
  await page.evaluate((n) => {
    const db = JSON.parse(localStorage.getItem('ai-demo-db-v1')!);
    db.content ??= [];
    const c = db.content.find((x: { key: string }) => x.key === 'contact.whatsapp');
    if (c) { c.body = n ?? ''; c.status = n ? 'published' : 'draft'; }
    else if (n) db.content.push({ key: 'contact.whatsapp', title: 'WhatsApp', body: n, status: 'published', updated_at: new Date().toISOString() });
    localStorage.setItem('ai-demo-db-v1', JSON.stringify(db));
  }, number);
  await page.reload();
}

test('no WhatsApp buttons until a real number is published', async ({ page }) => {
  await open(page, null);
  await expect(page.getByTestId('footer-whatsapp')).toHaveCount(0);
  await page.goto('/?skipintro#/product/nk-tara-riviera');
  await expect(page.getByTestId('product-detail')).toBeVisible();
  await expect(page.getByTestId('product-whatsapp')).toHaveCount(0);
});

test('footer and product page open WhatsApp with the store number and the piece only', async ({ page }) => {
  await open(page, '98765 43210');
  const footer = page.getByTestId('footer-whatsapp');
  await expect(footer).toHaveAttribute('href', /^https:\/\/wa\.me\/919876543210\?text=/);
  await page.goto('/?skipintro#/product/nk-tara-riviera');
  const ask = page.getByTestId('product-whatsapp');
  await expect(ask).toBeVisible();
  const href = decodeURIComponent((await ask.getAttribute('href'))!);
  expect(href).toMatch(/^https:\/\/wa\.me\/919876543210\?text=Hello .+, I would like to know more about .+ \(.+\)\.$/);
  await expect(ask).toHaveAttribute('target', '_blank');
});
