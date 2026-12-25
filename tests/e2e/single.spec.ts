import { existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test } from '@playwright/test';

const FILE = resolve('dist/single/nightline.html');

test('nightline.html runs by double-click, with no dev tools and no network', async ({ page }) => {
  expect(existsSync(FILE), 'run npm run build:single first').toBe(true);
  expect(statSync(FILE).size).toBeLessThan(3_000_000);
  const errors: string[] = [];
  const outside: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('request', (r) => !/^(file|data|blob):/.test(r.url()) && outside.push(r.url()));
  await page.goto(pathToFileURL(FILE).href);
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.locator('.hud')).toBeVisible();
  await expect(page.locator('.hud .speed b')).not.toHaveText('0');
  expect(await page.evaluate(() => '__NIGHTLINE__' in window)).toBe(false);
  // Nobody steers, so the run ends by itself.
  await expect(page.getByRole('button', { name: 'Drive again' })).toBeVisible({ timeout: 45_000 });
  expect(errors).toEqual([]);
  expect(outside).toEqual([]);
});
