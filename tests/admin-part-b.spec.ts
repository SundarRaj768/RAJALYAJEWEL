import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { TRYON_ON, TRYON_OFF_REASON } from './helpers/features.ts';

/** Phase 3 Part B admin flows against the in-browser demo backend. */
test.skip(({ viewport }) => (viewport?.width ?? 1440) < 1000, 'admin flows run on desktop');

const ACC = { owner: ['owner@demo.aurum', 'Owner#2026'], products: ['products@demo.aurum', 'Products#2026'], viewer: ['viewer@demo.aurum', 'Viewer#2026'] } as const;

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
async function signIn(page: Page, who: keyof typeof ACC) {
  await page.goto('/#/admin');
  await page.getByLabel('Email').fill(ACC[who][0]);
  await page.getByLabel('Password').fill(ACC[who][1]);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
}
async function toast(page: Page) {
  const t = page.getByTestId('toast').last();
  await t.waitFor();
  return t.innerText();
}
/** Waits for a toast with this text (older toasts may still be on screen). */
const expectToast = (page: Page, text: string | RegExp) => expect(page.getByTestId('toast').filter({ hasText: text }).first()).toBeVisible();
async function catalogue(page: Page) {
  await page.goto('/?skipintro#/');
  await page.waitForFunction(() => !!localStorage.getItem('ai-catalogue-v2'));
  await page.waitForTimeout(400);
  return page.evaluate(() => JSON.parse(localStorage.getItem('ai-catalogue-v2')!));
}
/** A small transparent PNG made in the page (a gold ring shape). */
async function pngFile(page: Page) {
  const b64 = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 240;
    c.height = 160;
    const g = c.getContext('2d')!;
    g.strokeStyle = '#c9a14a';
    g.lineWidth = 18;
    g.beginPath();
    g.ellipse(120, 80, 90, 50, 0, 0, Math.PI * 2);
    g.stroke();
    return c.toDataURL('image/png').split(',')[1];
  });
  return { name: 'test-cutout.png', mimeType: 'image/png', buffer: Buffer.from(b64, 'base64') };
}

test('media library: upload, describe, protected delete', async ({ page }) => {
  const errors = watchErrors(page);
  await signIn(page, 'products');
  await page.getByRole('link', { name: 'Media library' }).click();
  await page.getByRole('tab', { name: 'Jewellery cut-outs' }).click();
  await page.getByTestId('upload-jewellery').setInputFiles(await pngFile(page));
  await expectToast(page, '1 photo added');
  const card = page.getByRole('button', { name: 'Details for test-cutout' });
  await expect(card).toBeVisible();
  await card.click();
  await page.getByRole('dialog').getByLabel('Description for screen readers (alt text)').fill('Gold ring outline');
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Delete' })).toHaveCount(0); // product managers cannot delete
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expectToast(page, 'saved');
  await page.screenshot({ path: 'screenshots/admin-media.png' });
  expect(errors).toEqual([]);
});

test('models: a pose goes live only after permission is recorded, and the site follows the studio', async ({ page }) => {
  test.skip(!TRYON_ON, TRYON_OFF_REASON);
  const errors = watchErrors(page);
  await signIn(page, 'owner');
  await page.getByRole('link', { name: 'Brand models' }).click();
  const pose = page.getByTestId('pose-card').first();
  await pose.getByRole('button', { name: 'Publish' }).click();
  await expectToast(page, 'permission');
  await page.getByRole('button', { name: 'Edit', exact: true }).first().click();
  await page.getByRole('dialog').getByRole('switch', { name: /written permission/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expectToast(page, 'Model saved');
  await pose.getByRole('button', { name: 'Publish' }).click();
  await expectToast(page, 'Pose published');
  await page.screenshot({ path: 'screenshots/admin-models.png' });

  // the website now reads its preview model from the published studio placements
  const c = await catalogue(page);
  expect(c.studio?.placements.length).toBe(17);
  expect(errors).toEqual([]);
});

test('Placement Studio: edit a piece as a draft, then publish it to the website', async ({ page }) => {
  test.skip(!TRYON_ON, TRYON_OFF_REASON);
  const errors = watchErrors(page);
  await signIn(page, 'owner');
  // make the studio model live first
  await page.getByRole('link', { name: 'Brand models' }).click();
  await page.getByRole('button', { name: 'Edit', exact: true }).first().click();
  await page.getByRole('dialog').getByRole('switch', { name: /written permission/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expectToast(page, 'Model saved');
  await page.getByTestId('pose-card').first().getByRole('button', { name: 'Publish' }).click();
  await expectToast(page, 'Pose published');

  await page.getByRole('link', { name: 'Placement Studio' }).first().click();
  await page.getByRole('link', { name: /Studio model/ }).click();
  await expect(page.getByTestId('placement-row')).toHaveCount(17);
  const row = page.getByTestId('placement-row').filter({ hasText: 'Kamala Lakshmi Pendant' });
  await row.getByRole('button', { name: 'Edit' }).click();
  const sel = page.getByTestId('studio-selected');
  await expect(sel).toBeVisible();
  const before = await sel.boundingBox();
  await sel.hover();
  await page.mouse.down();
  await page.mouse.move(before!.x + before!.width / 2 + 30, before!.y + before!.height / 2 + 12, { steps: 6 });
  await page.mouse.up();
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expectToast(page, 'Draft saved');
  // a draft does not change the live site
  let c = await catalogue(page);
  const live = (id: string) => c.studio.placements.filter((p: { legacy_id: string }) => p.legacy_id === id);
  expect(live('nk-kamala-pendant')).toHaveLength(1);
  const oldX = live('nk-kamala-pendant')[0].x;

  await page.goto('/#/admin/studio');
  await page.getByRole('link', { name: /Studio model/ }).click();
  const draft = page.getByTestId('placement-row').filter({ hasText: 'Kamala Lakshmi Pendant' }).filter({ hasText: 'draft' });
  await draft.getByRole('button', { name: 'Publish' }).click();
  await expectToast(page, 'Published');
  await page.screenshot({ path: 'screenshots/admin-placement-studio.png' });
  c = await catalogue(page);
  expect(live('nk-kamala-pendant')).toHaveLength(1);
  expect(live('nk-kamala-pendant')[0].x).toBeGreaterThan(oldX);
  expect(errors).toEqual([]);
});

test('website content and showroom changes reach the site', async ({ page }) => {
  await signIn(page, 'owner');
  await page.getByRole('link', { name: 'Website content' }).click();
  const ann = page.getByTestId('content-announcement');
  await ann.getByRole('textbox').fill('<b>Sale</b>');
  await ann.getByRole('button', { name: 'Publish' }).click();
  await expectToast(page, /HTML/);
  await ann.getByRole('textbox').fill('Closed on 25 December');
  await ann.getByRole('button', { name: 'Publish' }).click();
  await expectToast(page, 'Published');
  const phone = page.getByTestId('content-contact.phone');
  await phone.getByRole('textbox').fill('+91 44 1234 5678');
  await phone.getByRole('button', { name: 'Publish' }).click();
  await toast(page);
  await page.screenshot({ path: 'screenshots/admin-content.png' });

  await page.getByRole('link', { name: 'Showroom', exact: true }).click();
  await page.getByRole('button', { name: 'Hide Rings' }).click();
  await page.getByRole('button', { name: 'Move Bridal Sets up' }).click();
  await page.getByRole('button', { name: 'Publish' }).click();
  await expectToast(page, 'Showroom published');

  await page.goto('/?skipintro#/');
  await expect(page.getByTestId('announcement')).toContainText('Closed on 25 December');
  await page.locator('footer').scrollIntoViewIfNeeded();
  await expect(page.locator('footer')).toContainText('+91 44 1234 5678');
  const c = await page.evaluate(() => JSON.parse(localStorage.getItem('ai-catalogue-v2')!));
  expect(c.showroom.hidden).toContain('rings');
});

test('CSV: a bad row blocks the whole import; a clean file imports', async ({ page }) => {
  await signIn(page, 'products');
  await page.getByRole('link', { name: 'Import & export' }).click();
  await page.getByRole('button', { name: 'Export products' }).click();
  await expect(page.getByLabel('CSV text')).toHaveValue(/^sku,name,slug,category/);
  await expect(page.getByLabel('CSV text')).toHaveValue(/purchase_cost/); // product managers see cost
  const bad = 'sku,name,category,price,status\nAI-AN-0950,Test Anklet,anklets,3500,draft\nAI-AN-0951,Broken Anklet,nowhere,3500,draft\n';
  await page.getByLabel('CSV text').fill(bad);
  await page.getByRole('button', { name: 'Check pasted text' }).click();
  await expect(page.getByTestId('import-results')).toContainText('Unknown category');
  await expect(page.getByRole('button', { name: /Import 2 rows/ })).toBeDisabled();
  await page.getByLabel('CSV text').fill(bad.replace('nowhere', 'anklets'));
  await page.getByRole('button', { name: 'Check pasted text' }).click();
  await page.getByRole('button', { name: /Import 2 rows/ }).click();
  await expectToast(page, 'Imported 2 products');
  await page.goto('/#/admin/products');
  await page.getByPlaceholder('Search name, SKU or material').fill('Anklet');
  await expect(page.getByTestId('product-row')).toHaveCount(2);
});

test('viewer cannot upload, place or publish', async ({ page }) => {
  test.skip(!TRYON_ON, TRYON_OFF_REASON);
  await signIn(page, 'viewer');
  await page.getByRole('link', { name: 'Media library' }).click();
  await expect(page.getByRole('button', { name: /Upload/ })).toHaveCount(0);
  await page.getByRole('link', { name: 'Brand models' }).click();
  await expect(page.getByRole('button', { name: 'Publish' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Website content' }).click();
  await expect(page.getByRole('button', { name: 'Publish' })).toHaveCount(0);
});

test('staff can change their own password', async ({ page }) => {
  await signIn(page, 'viewer');
  await page.getByRole('button', { name: 'Change password' }).click();
  await page.getByRole('dialog').getByLabel('New password', { exact: true }).fill('Lotus-and-pearl-21');
  await page.getByRole('dialog').getByLabel('Repeat new password').fill('Lotus-and-pearl-21');
  await page.getByRole('dialog').getByRole('button', { name: 'Save password' }).click();
  await expectToast(page, 'Password changed');
});

test('models: the face in a pose photo is found in the browser so the website can frame it', async ({ page, viewport }) => {
  test.skip(!TRYON_ON, TRYON_OFF_REASON);
  test.skip((viewport?.width ?? 1440) < 1000, 'model loading once is enough');
  test.setTimeout(120_000);
  await signIn(page, 'owner');
  await page.getByRole('link', { name: 'Brand models' }).click();
  await page.getByTestId('pose-card').first().getByRole('button', { name: 'Edit' }).click();
  const face = page.getByTestId('pose-face');
  await face.getByRole('button', { name: /Find/ }).click();
  await expect(face).toContainText('Face found', { timeout: 90_000 });
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expectToast(page, 'Pose saved');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('ai-demo-db-v1')!).poses[0].face);
  expect(saved.x).toBeGreaterThan(0.3);
  expect(saved.x).toBeLessThan(0.7);
  expect(saved.y).toBeGreaterThan(0.1);
  expect(saved.y).toBeLessThan(0.45);
});

test('customer messages: automatic order emails show as not set up until the store Gmail is connected', async ({ page }) => {
  await signIn(page, 'owner');
  await page.goto('/#/admin/messages');
  const card = page.getByTestId('email-card');
  await expect(card).toContainText('Once your store Gmail is connected');
  await expect(page.getByText('Not set up')).toBeVisible();
  // nothing to test until it is on
  await expect(page.getByRole('button', { name: 'Send me a test email' })).toHaveCount(0);
});
