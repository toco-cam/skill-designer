import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { expect, test } from '@playwright/test';

const file = fileURLToPath(new URL('../dist/skill-designer.html', import.meta.url));

// Build the release file first, so this test always checks the current code.
test.beforeAll(() => {
  execFileSync('node', [fileURLToPath(new URL('../scripts/build.js', import.meta.url))]);
});

test('the release file works from file:// with no server', async ({ page }) => {
  const requests = [];
  page.on('request', (request) => requests.push(request.url()));
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto(pathToFileURL(file).href);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Check');
  await page.keyboard.press('Escape');
  await page.keyboard.press('t');

  await expect(page.locator('.node')).toHaveCount(2);
  await expect(page.locator('.node.selected')).toHaveAttribute('data-type', 'decision');
  await expect(page.locator('#mermaid')).toHaveValue(/n1\{"Check"\}/);
  // The clipboard API is blocked here, so this checks the fallback copy.
  await page.getByRole('button', { name: 'Show Mermaid code' }).click();
  await page.getByRole('button', { name: 'Copy for Obsidian' }).click();
  await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();

  // The page is one file: it loads nothing more.
  expect(requests).toHaveLength(1);
  expect(errors).toEqual([]);
});
