import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

test('look placement tool edits a piece box and exports valid JSON', async ({ page }) => {
  await page.goto('/?placement');
  const tool = page.getByTestId('placement-tool');
  await expect(tool).toBeVisible();
  await tool.getByTestId('pt-look').selectOption('champagne-diamond');
  await tool.getByTestId('pt-product').selectOption('bc-tara-tennis');
  await tool.getByTestId('pt-x').fill('0.6');
  // drag the active box
  const box = (await tool.getByTestId('pt-active-layer').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 20, box.y + box.height / 2 + 10, { steps: 4 });
  await page.mouse.up();
  const download = page.waitForEvent('download');
  await tool.getByTestId('pt-export').click();
  const file = await (await download).path();
  const json = JSON.parse(readFileSync(file!, 'utf8'));
  expect(json.version).toBe(2);
  expect(json.looks['champagne-diamond'].width).toBe(1122);
  const piece = json.looks['champagne-diamond'].pieces.find((p: { productId: string }) => p.productId === 'bc-tara-tennis');
  expect(piece.x).toBeGreaterThan(0.6);
  for (const k of ['x', 'y', 'w', 'h']) expect(typeof piece[k]).toBe('number');
  await tool.getByTestId('pt-import-text').fill('{"version":2}');
  await tool.getByTestId('pt-import').click();
  await expect(tool.getByTestId('pt-errors')).toBeVisible();
  await tool.getByTestId('pt-import-text').fill(JSON.stringify(json));
  await tool.getByTestId('pt-import').click();
  await expect(tool.getByTestId('pt-errors')).toHaveCount(0);
  await page.screenshot({ path: 'screenshots/desktop-p3-06-placement-tool.png' });
});
