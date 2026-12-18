import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { TRYON_ON } from './helpers/features.ts';

/**
 * Phase 4.8: the Content-Security-Policy in public/_headers (served by Cloudflare) allows exactly the inline startup
 * script that ships, and the main pages run under it with no blocked resources.
 */
const csp = /Content-Security-Policy: (.+)/.exec(readFileSync('public/_headers', 'utf8'))![1];

test('the policy allows the built inline script', () => {
  const hashes = execFileSync('node', ['scripts/csp-hash.mjs', 'dist/index.html'], { encoding: 'utf8' }).trim().split('\n');
  for (const h of hashes) expect(csp).toContain(h);
});

test('main pages work under the policy', async ({ page, viewport }) => {
  test.skip((viewport?.width ?? 1440) < 1000, 'once is enough');
  test.setTimeout(150_000);
  const blocked: string[] = [];
  page.on('console', (m) => { if (/Content Security Policy|Refused to/i.test(m.text())) blocked.push(m.text()); });
  await page.route('**/*', async (route) => {
    if (route.request().resourceType() !== 'document') return route.continue();
    const res = await route.fetch();
    await route.fulfill({ response: res, headers: { ...res.headers(), 'content-security-policy': csp.replace('upgrade-insecure-requests', '') } });
  });
  await page.addInitScript(() => sessionStorage.setItem('ai-intro-seen', '1'));
  for (const url of ['/?intro#/', '/?skipintro#/', '/?skipintro#/product/er-tara-drops', ...(TRYON_ON ? ['/?skipintro#/studio'] : []), '/#/checkout', '/#/account', '/#/admin']) {
    await page.goto(url);
    await page.waitForTimeout(1500);
  }
  // the try-on models (WebAssembly, model files, camera-free photo mode) run under the policy
  if (TRYON_ON) await page.goto('/?skipintro#/try-on?p=er-kamala-jhumka');
  if (TRYON_ON) await page.getByTestId('try-on-file').setInputFiles('public/images/looks/sapphire-silk.webp');
  if (TRYON_ON) await expect(page.getByTestId('try-on-canvas')).toHaveAttribute('data-tracked', 'face', { timeout: 90_000 });
  expect(blocked).toEqual([]);
});
