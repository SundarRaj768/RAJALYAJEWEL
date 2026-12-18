import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { TRYON_ON, TRYON_OFF_REASON } from './helpers/features.ts';

const SHOTS = 'screenshots';

/** Collects console errors and failed requests for the whole test. */
function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('requestfailed', (r) => errors.push(`failed: ${r.url()}`));
  page.on('response', (r) => r.status() >= 400 && errors.push(`${r.status()}: ${r.url()}`));
  return errors;
}

const skipIntro = (page: Page) => page.addInitScript(() => { sessionStorage.setItem('ai-intro-seen', '1'); sessionStorage.setItem('ai-showroom-view', 'room'); });
const isPhoneLayout = (page: Page) => (page.viewportSize()?.width ?? 1440) < 900;

async function chooseCategory(page: Page, name: string) {
  await page.getByRole('navigation', { name: 'Showroom collections' }).getByRole('button', { name, exact: true }).click();
}

test.describe('Entry animation', () => {
  test('the product-first shop opens straight on the products (no door intro)', async ({ page }) => {
    test.skip(TRYON_ON, 'the showroom plays the intro');
    const errors = watchErrors(page);
    await page.goto('/');
    await expect(page.getByTestId('shop-grid')).toBeVisible();
    await expect(page.getByTestId('intro')).toHaveCount(0);
    await expect(page.getByTestId('product-card').first()).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('plays the intro, reveals the showroom and does not replay in the same session', async ({ page }, info) => {
    test.skip(!TRYON_ON, TRYON_OFF_REASON);
    const errors = watchErrors(page);
    await page.goto('/');
    const intro = page.getByTestId('intro');
    await expect(intro).toBeVisible();
    await expect(page.getByRole('button', { name: /skip intro/i })).toBeVisible();
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${SHOTS}/${info.project.name}-01-intro-brand.png` });
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${SHOTS}/${info.project.name}-02-intro-doors.png` });
    await expect(intro).toBeHidden({ timeout: 6000 });
    // the first screen: the model and the jewellery tray (or the shop grid when try-on is off)
    await expect(page.getByTestId(TRYON_ON ? 'dress-stage' : 'shop-grid')).toBeVisible();
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${SHOTS}/${info.project.name}-03-showroom.png` });

    await page.reload();
    await expect(page.getByTestId('intro')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('skip intro works', async ({ page }) => {
    await page.goto('/?intro');
    await page.getByRole('button', { name: /skip intro/i }).click();
    await expect(page.getByTestId('intro')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /open shopping bag/i })).toBeVisible();
  });
});

test.describe('Showroom', () => {
  test.beforeEach(async ({ page }) => {
    await skipIntro(page);
  });

  test('every category focuses its display and updates the products', async ({ page }, info) => {
    test.skip(!TRYON_ON, TRYON_OFF_REASON); // covered by shop.spec.ts
    const errors = watchErrors(page);
    await page.goto('/');
    const names = ['Necklaces', 'Earrings', 'Bangles', 'Rings', 'Bracelets', 'Bridal', 'New Arrivals'];
    for (const name of names) {
      await chooseCategory(page, name);
      await page.waitForTimeout(isPhoneLayout(page) ? 300 : 1600);
      if (isPhoneLayout(page)) {
        const heading = name === 'Bridal' ? 'Bridal Collections' : name;
        await expect(page.getByRole('heading', { name: heading, level: 2 })).toBeVisible();
        await expect(page.locator('#showroom li[data-index]').first()).toBeVisible();
      } else {
        await expect(page.locator('#showroom').getByRole('complementary')).toBeVisible();
        const label = name === 'Bridal' ? 'Bridal Collections collection' : `${name} collection`;
        await expect(page.locator('#showroom').getByRole('complementary', { name: label })).toBeVisible();
      }
      if (name === 'Necklaces' || name === 'Bridal') {
        await page.screenshot({ path: `${SHOTS}/${info.project.name}-04-category-${name.toLowerCase()}.png` });
      }
    }
    if (!isPhoneLayout(page)) {
      // next piece changes the product
      const title = page.locator('#showroom').getByRole('complementary').locator('h3');
      const first = await title.textContent();
      await page.locator('#showroom').getByRole('button', { name: 'Next piece' }).click();
      await expect(title).not.toHaveText(first ?? '');
      // a display in the room is also a control
      await chooseCategory(page, 'Overview');
      await page.waitForTimeout(1600);
      await page.getByRole('button', { name: 'Explore Rings' }).click();
      await expect(page.locator('#showroom').getByRole('complementary', { name: 'Rings collection' })).toBeVisible();
      // keyboard: displays are reachable and operable
      await page.getByRole('button', { name: 'Explore Earrings' }).focus();
      await page.keyboard.press('Enter');
      await expect(page.locator('#showroom').getByRole('complementary', { name: 'Earrings collection' })).toBeVisible();
    }
    expect(errors).toEqual([]);
  });

  test('shopping bag: add, update quantity, remove and persist', async ({ page }, info) => {
    test.skip(!TRYON_ON, TRYON_OFF_REASON); // covered by shop.spec.ts
    const errors = watchErrors(page);
    await page.goto('/');
    await chooseCategory(page, 'Rings');
    await page.waitForTimeout(isPhoneLayout(page) ? 400 : 1600);
    const scope = isPhoneLayout(page) ? page.locator('#showroom li[data-index]').first() : page.locator('#showroom').getByRole('complementary');
    await scope.getByRole('button', { name: 'Add to Bag' }).click();
    const drawer = page.getByRole('dialog', { name: 'Shopping bag' });
    await expect(drawer).toBeVisible();
    await expect(page.getByTestId('bag-count')).toHaveText('1');
    await expect(drawer.getByTestId('bag-line')).toHaveCount(1);
    await page.screenshot({ path: `${SHOTS}/${info.project.name}-05-bag.png` });

    const subtotalOne = await drawer.getByTestId('bag-subtotal').textContent();
    await drawer.getByRole('button', { name: /increase quantity/i }).click();
    await expect(drawer.getByTestId('bag-qty')).toHaveText('2');
    await expect(page.getByTestId('bag-count')).toHaveText('2');
    await expect(drawer.getByTestId('bag-subtotal')).not.toHaveText(subtotalOne ?? '');
    await expect(drawer.getByTestId('go-checkout')).toHaveAttribute('href', '#/checkout');

    // persists across reloads
    await page.reload();
    await expect(page.getByTestId('bag-count')).toHaveText('2');
    await page.getByTestId('bag-button').click();
    await drawer.getByRole('button', { name: /decrease quantity/i }).click();
    await expect(drawer.getByTestId('bag-qty')).toHaveText('1');
    await drawer.getByRole('button', { name: /^remove/i }).click();
    await expect(drawer.getByText('Your bag is empty')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
    await expect(page.getByTestId('bag-count')).toHaveCount(0);
    const stored = await page.evaluate(() => localStorage.getItem('ai-bag-v1'));
    expect(stored).toBe('[]');
    expect(errors).toEqual([]);
  });

  test('product details open as their own view and close with Escape', async ({ page }, info) => {
    await page.goto('/');
    if (TRYON_ON) {
      await page.mouse.wheel(0, 60);
      await page.locator('#new-arrivals').scrollIntoViewIfNeeded();
      await page.waitForTimeout(1200);
      const card = page.locator('#new-arrivals').getByTestId('product-card').first();
      await card.hover();
      await card.getByRole('button', { name: 'View Details' }).click();
    } else {
      await page.getByTestId('shop-list').getByTestId('product-card').first().getByRole('button', { name: /^View / }).click();
    }
    const detail = page.getByTestId('product-detail');
    await expect(detail).toBeVisible();
    await expect(page).toHaveURL(/#\/product\//);
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${SHOTS}/${info.project.name}-06-product-detail.png` });
    await page.keyboard.press('Escape');
    await expect(detail).toBeHidden();
  });

  test('favourites are saved', async ({ page }) => {
    test.skip(!TRYON_ON, TRYON_OFF_REASON); // covered by shop.spec.ts
    await page.goto('/');
    await chooseCategory(page, 'Earrings');
    await page.waitForTimeout(isPhoneLayout(page) ? 300 : 1500);
    const scope = isPhoneLayout(page) ? page.locator('#showroom li[data-index]').first() : page.locator('#showroom').getByRole('complementary');
    await scope.getByRole('button', { name: /add .* to wishlist/i }).click();
    const fav = await page.evaluate(() => JSON.parse(localStorage.getItem('ai-favourites-v1') || '[]'));
    expect(fav.length).toBe(1);
  });

  test('sections render without broken images or horizontal overflow', async ({ page }, info) => {
    const errors = watchErrors(page);
    await page.goto('/');
    await page.mouse.wheel(0, 60);
    // the product-first shop has no editorial sections: only the products and the footer
    const ids = TRYON_ON ? ['studio', 'collections', 'signature', 'bridal', 'new-arrivals', 'story'] : [];
    if (!TRYON_ON) for (const id of ['collections', 'signature', 'bridal', 'new-arrivals', 'story']) await expect(page.locator(`#${id}`)).toHaveCount(0);
    for (const id of ids) {
      await page.locator(`#${id}`).scrollIntoViewIfNeeded();
      await page.mouse.wheel(0, 200);
      await page.waitForTimeout(1600);
      await page.screenshot({ path: `${SHOTS}/${info.project.name}-07-${id}.png` });
    }
    await page.locator('footer').scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    const broken = await page.evaluate(() =>
      Array.from(document.images)
        .filter((img) => img.complete && img.naturalWidth === 0)
        .map((img) => img.src),
    );
    expect(broken).toEqual([]);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });
});

test.describe('Accessibility and fallbacks', () => {
  test('reduced motion: short intro and content is shown immediately', async ({ browser }) => {
    const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    await page.goto('/');
    await expect(page.getByTestId('intro')).toHaveCount(0, { timeout: 2500 });
    if (!TRYON_ON) {
      // with reduced motion the cards are there at once, not waiting to rise in
      await expect(page.getByTestId('product-card').first()).toBeVisible();
      expect(await page.getByTestId('shop-list').locator('li').first().evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
      await ctx.close();
      return;
    }
    await page.mouse.wheel(0, 60);
    await page.locator('#bridal').scrollIntoViewIfNeeded();
    await expect(page.locator('#bridal h2')).toBeVisible();
    const opacity = await page.locator('#bridal figure').first().evaluate((el) => getComputedStyle(el).clipPath);
    expect(opacity === 'none' || opacity === '').toBeTruthy();
    await ctx.close();
  });

  test('signature pieces are real photographs (no illustrated 3D stand-in)', async ({ page }) => {
    test.skip(!TRYON_ON, 'the product-first shop has no signature section');
    await page.goto('/');
    await page.mouse.wheel(0, 60);
    await page.locator('#signature').waitFor({ state: 'attached', timeout: 15000 });
    await page.locator('#signature').scrollIntoViewIfNeeded();
    await expect(page.getByRole('button', { name: 'View in 3D' })).toHaveCount(0);
    await expect(page.locator('#signature img[src*="images/editorial/signature-"]').first()).toBeVisible();
  });

  test('keyboard: skip link and header navigation', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'desktop only');
    await skipIntro(page);
    await page.goto('/');
    await expect(page.getByTestId('bag-button')).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
    if (!TRYON_ON) {
      // no section links in the header: the search box is reachable from the keyboard
      await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0);
      await page.getByTestId('shop-search').focus();
      await page.keyboard.type('jhumka');
      await expect(page.getByTestId('shop-count')).toContainText('jhumka');
      return;
    }
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Bridal' }).focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#bridal/);
  });
});
