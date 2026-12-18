import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import data from '../src/data/products.json' with { type: 'json' };
import { TRYON_ON, TRYON_OFF_REASON } from './helpers/features.ts';

test.skip(!TRYON_ON, TRYON_OFF_REASON);

const SHOTS = 'screenshots';
const products = data.products as { id: string; name: string; price: number; category: string; look: string }[];
const isPhone = (page: Page) => (page.viewportSize()?.width ?? 1440) < 900;

function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

/** Fresh state once per test (survives reloads inside the test). */
async function freshStart(page: Page) {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('__fresh')) {
      localStorage.clear();
      sessionStorage.setItem('__fresh', '1');
    }
    sessionStorage.setItem('ai-intro-seen', '1');
  });
}

async function openStudio(page: Page) {
  await page.goto('/');
  await page.mouse.wheel(0, 60); // sections below the showroom load on first interaction
  await page.locator('#studio').waitFor({ state: 'attached', timeout: 15000 });
  await page.locator('#studio').scrollIntoViewIfNeeded();
  await expect(page.getByTestId('studio-gallery')).toBeVisible();
}

const model = (page: Page) => page.getByTestId('studio-model');
const nav = (page: Page) => page.locator('nav[aria-label="Studio collections"]').first();

async function pick(page: Page, category: string, productName: string) {
  await nav(page).getByRole('button', { name: category, exact: true }).click();
  await page.getByTestId('studio-gallery').getByRole('button', { name: new RegExp(`^${productName}`) }).click();
}
const price = (id: string) => products.find((p) => p.id === id)!.price;
const lookOf = (id: string) => products.find((p) => p.id === id)!.look;
async function showSummary(page: Page) {
  if (isPhone(page) && !(await page.getByTestId('look-summary').isVisible())) await page.getByTestId('mobile-look-toggle').click();
}
async function showInfo(page: Page) {
  if (isPhone(page)) await page.getByTestId('mobile-info-toggle').click();
}

test.describe('Build Your Look studio', () => {
  test.beforeEach(async ({ page }) => freshStart(page));

  test('category selection updates the product gallery', async ({ page }) => {
    await openStudio(page);
    for (const [cat, id] of [['Earrings', 'earrings'], ['Rings', 'rings'], ['Bridal Set', 'bridal']]) {
      await nav(page).getByRole('button', { name: cat, exact: true }).click();
      const expected = products.filter((p) => p.category === id).map((p) => p.name);
      const shown = await page.getByTestId('studio-gallery').locator('button').evaluateAll((bs) => bs.map((b) => b.querySelector('.font-serif')?.textContent ?? ''));
      expect(shown).toEqual(expected);
    }
  });

  test('pieces stack in the look and the camera moves to each real piece', async ({ page }, info) => {
    const errors = watchErrors(page);
    await openStudio(page);
    await showSummary(page);
    await page.getByTestId('look-summary').getByRole('button', { name: /reset look/i }).click();
    await expect(page.getByTestId('look-item')).toHaveCount(0);

    const steps: [string, string, string][] = [
      ['Necklaces', 'Rani Kundan Choker', 'nk-rani-kundan'],
      ['Earrings', 'Neela Kundan Chandelier Earrings', 'er-neela-chandelier'],
      ['Bangles', 'Navaratna Kemp Bangles', 'bg-navaratna'],
      ['Rings', 'Tara Diamond Ring', 'rg-tara-solitaire'],
    ];
    for (const [cat, name, id] of steps) {
      await pick(page, cat, name);
      // the photo the piece was shot in, framed on the piece
      await expect(model(page)).toHaveAttribute('data-photo', lookOf(id));
      await expect(model(page)).toHaveAttribute('data-focus', id);
      await expect(model(page).locator(`[data-focus-frame="${id}"]`)).toHaveCount(1);
      if (id === 'nk-rani-kundan' || id === 'rg-tara-solitaire') {
        await page.waitForTimeout(1200);
        await model(page).screenshot({ path: `${SHOTS}/${info.project.name}-p3-${id === 'nk-rani-kundan' ? '01-necklace' : '02-ring'}.png` });
      }
    }
    await nav(page).getByRole('button', { name: 'Bridal Set', exact: true }).click();
    await expect(model(page)).toHaveAttribute('data-focus', 'full');

    await showSummary(page);
    await expect(page.getByTestId('look-item')).toHaveCount(4);
    const sum = steps.reduce((t, [, , id]) => t + price(id), 0);
    expect(Number((await page.getByTestId('look-total').textContent())!.replace(/[^\d]/g, ''))).toBe(sum);

    // individual removal keeps the rest
    await page.getByRole('button', { name: 'Remove Neela Kundan Chandelier Earrings from the look' }).click();
    await expect(page.getByTestId('look-item')).toHaveCount(3);
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${SHOTS}/${info.project.name}-p3-03-studio.png` });
    expect(errors).toEqual([]);
  });

  test('gold hotspots on the photo add the piece; a complete look can be worn in one tap', async ({ page }) => {
    await openStudio(page);
    await showSummary(page);
    await page.getByTestId('look-summary').getByRole('button', { name: /reset look/i }).click();
    await expect(page.getByTestId('look-item')).toHaveCount(0);
    await model(page).locator('[data-hotspot="nk-kamala-pendant"]').click();
    await expect(page.getByTestId('look-item')).toHaveCount(1);
    await expect(model(page)).toHaveAttribute('data-focus', 'nk-kamala-pendant');

    await nav(page).getByRole('button', { name: 'Looks', exact: true }).click();
    await page.getByTestId('studio-gallery').getByRole('button', { name: /^Look 3:/ }).click();
    await expect(model(page)).toHaveAttribute('data-photo', 'maroon-temple');
    await page.getByTestId('wear-look').click();
    // necklace, jhumkas, bangles and ring from that photograph
    await showSummary(page);
    await expect(page.getByTestId('look-item')).toHaveCount(4);
    for (const id of ['nk-gajalakshmi', 'er-gopuram-jhumka', 'bg-navaratna', 'rg-navaratna']) {
      await expect(page.getByTestId('look-summary')).toContainText(products.find((p) => p.id === id)!.name);
    }
  });

  test('preview model: pieces from different photos are worn together on one model', async ({ page }, info) => {
    const errors = watchErrors(page);
    await openStudio(page);
    await showSummary(page);
    await page.getByTestId('look-summary').getByRole('button', { name: /reset look/i }).click();
    await expect(page.getByTestId('look-item')).toHaveCount(0);
    await page.getByTestId('mode-toggle').getByRole('button', { name: 'Preview model' }).click();
    await expect(model(page)).toHaveAttribute('data-photo', 'preview');
    await pick(page, 'Necklaces', 'Rani Kundan Choker');
    await pick(page, 'Earrings', 'Mayil Grand Jhumkas');
    await pick(page, 'Bracelets', 'Tara Diamond Tennis Bracelet');
    // the model photo never changes; each piece is a layer on her
    await expect(model(page)).toHaveAttribute('data-photo', 'preview');
    for (const [slot, id] of [['necklace', 'nk-rani-kundan'], ['earrings', 'er-mayil-jhumka'], ['bracelet', 'bc-tara-tennis']]) {
      await expect(model(page).locator(`img[data-layer="${slot}"][data-product="${id}"]`)).toHaveCount(1);
    }
    // swapping the necklace replaces only that layer
    await pick(page, 'Necklaces', 'Lakshmi Emerald Temple Necklace');
    await expect(model(page).locator('img[data-layer="necklace"]')).toHaveCount(1, { timeout: 3000 });
    await expect(model(page).locator('img[data-product="nk-lakshmi-emerald"]')).toHaveCount(1);
    await expect(model(page).locator('img[data-product="er-mayil-jhumka"]')).toHaveCount(1);
    await page.waitForTimeout(1300);
    await model(page).screenshot({ path: `${SHOTS}/${info.project.name}-p3-07-preview-model.png` });
    // a piece without a preview says so and offers its real photo
    await pick(page, 'Bangles', 'Navaratna Kemp Bangles');
    await expect(page.getByTestId('preview-missing')).toBeVisible();
    await page.getByTestId('preview-missing').getByRole('button', { name: 'See real photo' }).click();
    await expect(model(page)).toHaveAttribute('data-photo', 'maroon-temple');
    expect(errors).toEqual([]);
  });

  test('complete look goes into the bag with the right subtotal', async ({ page }) => {
    await openStudio(page);
    await showSummary(page);
    const ids = ['nk-kamala-pendant', 'er-kamala-jhumka']; // default look
    await page.getByTestId('look-summary').getByRole('button', { name: /add complete look to bag/i }).click();
    const drawer = page.getByRole('dialog', { name: 'Shopping bag' });
    await expect(drawer.locator('[data-kind="look"]')).toHaveCount(1);
    const expected = ids.reduce((t, id) => t + price(id), 0);
    expect(Number((await drawer.getByTestId('bag-subtotal').textContent())!.replace(/[^\d]/g, ''))).toBe(expected);
    await expect(page.getByTestId('bag-count').first()).toHaveText('2');
    await drawer.getByRole('button', { name: /increase quantity of my look/i }).click();
    expect(Number((await drawer.getByTestId('bag-subtotal').textContent())!.replace(/[^\d]/g, ''))).toBe(expected * 2);
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
    await page.getByTestId('look-summary').getByRole('button', { name: /add complete look to bag/i }).click();
    await expect(drawer.locator('[data-kind="look"]')).toHaveCount(1);
    await expect(drawer.getByTestId('bag-qty')).toHaveText('3');
  });

  test('wishlist persists after refresh and moves to the bag', async ({ page }) => {
    await openStudio(page);
    await pick(page, 'Rings', 'Sona Twin Band Rings');
    await showInfo(page);
    await page.getByTestId('studio-info').getByRole('button', { name: /add sona twin band rings to wishlist/i }).click();
    await expect(page.getByTestId('wishlist-count')).toHaveText('1');
    await page.reload();
    await expect(page.getByTestId('wishlist-count')).toHaveText('1');
    await page.getByTestId('wishlist-button').click();
    const drawer = page.getByTestId('saved-drawer');
    await expect(drawer.getByTestId('wishlist-item')).toHaveCount(1);
    await drawer.getByRole('button', { name: /move to bag/i }).click();
    await expect(drawer.getByTestId('wishlist-item')).toHaveCount(0);
  });

  test('saved looks can be renamed, restored and deleted', async ({ page }) => {
    await openStudio(page);
    await showSummary(page);
    const summary = page.getByTestId('look-summary');
    await summary.getByRole('button', { name: /save look/i }).click();
    await summary.getByLabel('Name this look').fill('Evening');
    await summary.getByRole('button', { name: 'Save', exact: true }).click();
    await summary.getByRole('button', { name: /reset look/i }).click();
    await expect(page.getByTestId('look-item')).toHaveCount(0);
    await page.reload();
    await page.getByTestId('wishlist-button').click();
    const drawer = page.getByTestId('saved-drawer');
    await drawer.getByRole('tab', { name: /saved looks/i }).click();
    await expect(drawer.getByTestId('saved-look')).toHaveCount(1);
    await drawer.getByRole('button', { name: 'Rename Evening' }).click();
    await drawer.getByLabel('New name').fill('Reception');
    await drawer.getByRole('button', { name: 'Save name' }).click();
    await expect(drawer.getByText('Reception')).toBeVisible();
    await drawer.getByRole('button', { name: /restore look/i }).click();
    await expect(drawer).toBeHidden();
    await page.locator('#studio').scrollIntoViewIfNeeded();
    await showSummary(page);
    await expect(page.getByTestId('look-item')).toHaveCount(2);
    await expect(page.getByTestId('look-summary')).toContainText('Kamala Ruby Jhumkas');
    await page.getByTestId('wishlist-button').click();
    await drawer.getByRole('tab', { name: /saved looks/i }).click();
    await drawer.getByRole('button', { name: 'Delete Reception' }).click();
    await expect(drawer.getByTestId('saved-look')).toHaveCount(0);
  });

  test('corrupt stored data is ignored safely', async ({ page }) => {
    await page.addInitScript(() => {
      sessionStorage.setItem('ai-intro-seen', '1');
      localStorage.setItem('ai-look-v1', '{"state":{"look":{"necklace":"gone","ring":"rg-sona-twin"},"saved":"bad"},"version":1}');
      localStorage.setItem('ai-bag-v1', '[{"productId":"gone","quantity":3},"junk"]');
      localStorage.setItem('ai-favourites-v1', '{broken');
    });
    const errors = watchErrors(page);
    await openStudio(page);
    await showSummary(page);
    await expect(page.getByTestId('look-item')).toHaveCount(1);
    await expect(page.getByTestId('look-summary')).toContainText('Sona Twin Band Rings');
    await expect(page.getByTestId('bag-count')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('missing assets show fallbacks', async ({ page }) => {
    await page.route('**/images/looks/plum-kundan.webp', (r) => r.abort());
    await page.route('**/images/products/nk-rani-kundan*.webp', (r) => r.abort());
    await openStudio(page);
    await pick(page, 'Necklaces', 'Rani Kundan Choker');
    await expect(model(page).getByRole('status')).toContainText(/unavailable/i);
    await showInfo(page);
    await expect(page.getByTestId('studio-info').getByRole('status')).toContainText(/photo .*missing/i);
    await expect(page.getByTestId('studio-info').locator('img[data-fallback="true"]').first()).toBeVisible();
  });

  test('rapid switching settles on one photo with a still camera', async ({ page }) => {
    const errors = watchErrors(page);
    await openStudio(page);
    await nav(page).getByRole('button', { name: 'Necklaces', exact: true }).click();
    const tiles = page.getByTestId('studio-gallery').locator('button');
    for (let round = 0; round < 3; round++) for (let i = 0; i < 5; i++) await tiles.nth(i).click({ delay: 0 });
    await nav(page).getByRole('button', { name: 'Rings', exact: true }).click();
    await nav(page).getByRole('button', { name: 'Earrings', exact: true }).click();
    await nav(page).getByRole('button', { name: 'Necklaces', exact: true }).click();
    await page.waitForTimeout(1800);
    await expect(model(page).locator('[data-camera=""]')).toHaveCount(1);
    const focus = await model(page).getAttribute('data-focus');
    expect(products.find((p) => p.id === focus)?.category).toBe('necklaces');
    const a = await model(page).locator('[data-camera=""]').evaluate((el) => getComputedStyle(el).transform);
    await page.waitForTimeout(600);
    const b = await model(page).locator('[data-camera=""]').evaluate((el) => getComputedStyle(el).transform);
    expect(a).toBe(b);
    expect(errors).toEqual([]);
  });

  test('product detail shows specs, pairings and the piece on the model', async ({ page }, info) => {
    await openStudio(page);
    await pick(page, 'Earrings', 'Gopuram Temple Jhumkas');
    await showInfo(page);
    await page.getByTestId('studio-info').getByRole('button', { name: /view details/i }).click();
    const detail = page.getByTestId('product-detail');
    await expect(detail.getByTestId('product-specs')).toContainText('AI-ER-');
    await expect(detail.getByRole('heading', { name: 'Perfect pairings' })).toBeVisible();
    await detail.getByRole('button', { name: 'On the model' }).click();
    await expect(detail.getByTestId('detail-on-model').locator('img[data-look-photo="maroon-temple"]')).toHaveCount(1);
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${SHOTS}/${info.project.name}-p3-04-detail.png` });
    await detail.getByRole('button', { name: 'Preview on model' }).click();
    await expect(detail).toBeHidden();
  });
});

test.describe('Alignment and accessibility', () => {
  test('hotspots stay on the real piece at different screen sizes', async ({ browser }, info) => {
    test.skip(info.project.name !== 'desktop', 'runs its own viewports');
    const measure = async (width: number, height: number) => {
      const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
      const page = await ctx.newPage();
      await freshStart(page);
      await openStudio(page);
      await page.waitForTimeout(400);
      const r = await model(page).evaluate((el) => {
        const img = el.querySelector('img[data-look-photo]')!.getBoundingClientRect();
        const dot = el.querySelector('[data-hotspot="nk-kamala-pendant"]')!.getBoundingClientRect();
        return { x: (dot.left + dot.width / 2 - img.left) / img.width, y: (dot.top + dot.height / 2 - img.top) / img.height };
      });
      await ctx.close();
      return r;
    };
    const a = await measure(1440, 900);
    const b = await measure(1024, 768);
    const c = await measure(390, 844);
    const box = (data.products.find((p) => p.id === 'nk-kamala-pendant') as unknown as { box: { x: number; y: number; w: number; h: number } }).box;
    for (const m of [a, b, c]) {
      expect(Math.abs(m.x - (box.x + box.w / 2))).toBeLessThan(0.01);
      expect(Math.abs(m.y - (box.y + box.h / 2))).toBeLessThan(0.01);
    }
  });

  test('reduced motion: camera moves without animation', async ({ browser }, info) => {
    test.skip(info.project.name !== 'desktop', 'desktop only');
    const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    await freshStart(page);
    await openStudio(page);
    await nav(page).getByRole('button', { name: 'Rings', exact: true }).click();
    await page.waitForTimeout(120);
    const scale = await model(page).locator('[data-camera=""]').evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).a);
    expect(scale).toBeGreaterThan(1.5);
    await ctx.close();
  });

  test('phone: tapping a piece updates the model without scrolling', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'phone only');
    await freshStart(page);
    await openStudio(page);
    await page.getByTestId('studio-model').scrollIntoViewIfNeeded();
    await expect(page.getByTestId('mobile-category-bar')).toBeVisible();
    await expect(page.getByTestId('floating-bag')).toBeVisible();
    await page.getByTestId('mobile-category-bar').getByRole('button', { name: 'Earrings', exact: true }).click();
    const gallery = page.getByTestId('studio-gallery');
    await gallery.evaluate((el) => el.scrollBy({ left: 400 }));
    await page.waitForTimeout(400);
    expect(await gallery.evaluate((el) => el.scrollLeft)).toBeGreaterThan(100);
    // the tile must already be on screen, so any scroll after the tap would come from the page
    await gallery.getByRole('button', { name: /^Mayil Grand Jhumkas/ }).scrollIntoViewIfNeeded();
    const before = await page.evaluate(() => window.scrollY);
    await gallery.getByRole('button', { name: /^Mayil Grand Jhumkas/ }).tap();
    await expect(model(page)).toHaveAttribute('data-photo', 'ivory-ruby');
    await expect(model(page)).toHaveAttribute('data-focus', 'er-mayil-jhumka');
    const after = await page.evaluate(() => window.scrollY);
    expect(Math.abs(after - before)).toBeLessThan(40);
    await page.getByTestId('mobile-info-toggle').tap();
    await expect(page.getByTestId('studio-product-name')).toHaveText('Mayil Grand Jhumkas');
    await page.getByTestId('studio-model').scrollIntoViewIfNeeded();
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${SHOTS}/mobile-p3-05-phone-studio.png` });
  });
});
