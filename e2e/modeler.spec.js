import { expect, test } from '@playwright/test';

// Match a text area value that contains `text`.
const contains = (text) => new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));

test('model a small flow with the keyboard only', async ({ page }) => {
  await page.goto('/');
  const nodes = page.locator('.node');
  await expect(nodes).toHaveCount(1);

  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Check input');
  await page.keyboard.press('Escape');
  await expect(page.locator('.node.selected')).toHaveText('Check input');

  await page.keyboard.press('t');
  await expect(page.locator('.node.selected')).toHaveAttribute('data-type', 'decision');

  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(nodes).toHaveCount(5);
  await expect(page.locator('.node input, .caption input')).toHaveCount(0);
});

test('the side panel shows the Mermaid code of the model', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Check input');
  await page.keyboard.press('Escape');
  await expect(page.locator('#mermaid')).toHaveValue(contains('n1["Check input"]'));
  await expect(page.locator('#mermaid')).toHaveValue(contains('start --> n1'));
});

test('the Start element can be renamed', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Receive request');
  await page.keyboard.press('Escape');
  await expect(page.locator('.node-start')).toHaveText('Receive request');
});

test('t changes an element to an end', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('t');
  await page.keyboard.press('t');
  await expect(page.locator('.node.selected')).toHaveAttribute('data-type', 'end');
  await expect(page.locator('.node.selected')).toHaveText('End');
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('.node')).toHaveCount(2);
});

test('delete removes the selected element', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Backspace');
  await expect(page.locator('.node')).toHaveCount(2);
  await expect(page.locator('#mermaid')).toHaveValue(contains('start --> n2'));
});

test('clicking a line adds and edits its caption', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  // A vertical line has a zero-width box, so click its position with the mouse.
  const box = await page.locator('path.hit[data-edge="n2"]').boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.keyboard.type('yes');
  await page.keyboard.press('Enter');
  await expect(page.locator('.caption[data-edge="n2"]')).toHaveText('yes');
  await expect(page.locator('#mermaid')).toHaveValue(contains('n1 -->|"yes"| n2'));

  await page.locator('.caption[data-edge="n2"]').click();
  await page.keyboard.type('no');
  await page.keyboard.press('Escape');
  await expect(page.locator('.caption[data-edge="n2"]')).toHaveText('no');
  await expect(page.locator('.node input, .caption input')).toHaveCount(0);
});

test('cmd+z reverts the last change', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Check');
  await page.keyboard.press('Escape');
  await page.keyboard.press('t');
  await page.keyboard.press('Meta+z');
  await expect(page.locator('.node.selected')).toHaveAttribute('data-type', 'action');
  await page.keyboard.press('Meta+z');
  await expect(page.locator('.node.selected')).toHaveText('Action');
  await page.keyboard.press('Meta+z');
  await expect(page.locator('.node')).toHaveCount(1);
});

test('editing the Mermaid text updates the diagram', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Show Mermaid code' }).click();
  const code = page.locator('#mermaid');
  await code.fill('flowchart TD\n  start((Go)) --> a{Ok?}\n  a -->|yes| b[Ship]\n  a -->|no| c(((Stop)))');
  await expect(page.locator('.node')).toHaveCount(4);
  await expect(page.locator('.node[data-type="end"]')).toHaveText('Stop');
  await expect(page.locator('.caption')).toHaveText(['yes', 'no']);

  await code.fill('flowchart TD\n  start -> a');
  await expect(page.locator('#mermaid-error')).toContainText('Line 2');
  await expect(page.locator('.node')).toHaveCount(4);

  await code.blur();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('.node.selected')).toHaveText('Ok?');
});

test('cmd+x, cmd+c and cmd+v move and copy parts of the diagram', async ({ page }) => {
  await page.goto('/');
  const nodes = page.locator('.node');
  await page.keyboard.press('ArrowDown'); // n1
  await page.keyboard.press('ArrowDown'); // n2
  await page.keyboard.press('ArrowDown'); // n3
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Meta+x');
  await expect(nodes).toHaveCount(2);
  await expect(page.locator('.node.selected')).toHaveAttribute('data-id', 'n1');

  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Meta+v');
  await expect(page.locator('#hint')).toContainText('Start has one next step');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Meta+v');
  await expect(nodes).toHaveCount(4);

  await page.keyboard.press('Meta+c');
  await page.keyboard.press('Meta+v');
  await expect(nodes).toHaveCount(6);
});

test('cmd+i inserts a new element below the selected one', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('ArrowDown'); // n1
  await page.keyboard.press('ArrowDown'); // n2
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Meta+i'); // n3
  await expect(page.locator('.node')).toHaveCount(4);
  await expect(page.locator('#mermaid')).toHaveValue(contains('n1 --> n3'));
  await expect(page.locator('#mermaid')).toHaveValue(contains('n3 --> n2'));
});

test('the New diagram button resets the diagram, and undo brings it back', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.getByRole('button', { name: 'New diagram' }).click();
  await expect(page.locator('.node')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(page.locator('.node.selected input')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Meta+z');
  await expect(page.locator('.node')).toHaveCount(3);
});

test('the Mermaid sidebar is closed at the start and can be opened and closed', async ({ page }) => {
  await page.goto('/');
  const panel = page.locator('#code-body');
  await expect(panel).toBeHidden();
  await page.getByRole('button', { name: 'Show Mermaid code' }).click();
  await expect(panel).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('.node')).toHaveCount(2);
  await page.getByRole('button', { name: 'Hide Mermaid code' }).click();
  await expect(panel).toBeHidden();
});

test('Copy for Obsidian puts a mermaid code block on the clipboard', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');
  await page.keyboard.press('ArrowDown');
  await page.getByRole('button', { name: 'Show Mermaid code' }).click();
  await page.getByRole('button', { name: 'Copy for Obsidian' }).click();
  await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toBe('```mermaid\nflowchart TD\n  start(("Start"))\n  n1["Action"]\n  start --> n1\n```');
});

test('tab switches between the name and the line caption', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('ArrowDown'); // n1
  await page.keyboard.press('Enter');
  await page.keyboard.type('Check');
  await page.keyboard.press('Tab');
  await page.keyboard.type('first');
  await page.keyboard.press('Tab');
  await expect(page.locator('.node.selected input')).toHaveValue('Check');
  await page.keyboard.press('Escape');
  await expect(page.locator('#mermaid')).toHaveValue(contains('start -->|"first"| n1'));
  await expect(page.locator('#mermaid')).toHaveValue(contains('n1["Check"]'));

  await page.keyboard.press('Tab');
  await expect(page.locator('.caption input')).toHaveValue('first');
  await page.keyboard.press('Escape');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Tab');
  await expect(page.locator('#hint')).toContainText('no line into it');
});

test('the Shortcuts button opens a dialog with all shortcuts', async ({ page }) => {
  await page.goto('/');
  const dialog = page.getByRole('dialog', { name: 'Shortcuts' });
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: 'Shortcuts' }).click();
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('Insert a new action below the element');
  // Keys do not change the diagram while the dialog is open.
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('.node')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('.node')).toHaveCount(2);
});

test('the Markdown sidebar is one file: the diagram and a heading per link element', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');
  await page.getByRole('button', { name: 'Show Mermaid + Markdown' }).click();
  await expect(page.locator('.md-empty')).toBeVisible();

  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.keyboard.type('#Check input');
  await page.keyboard.press('Escape');
  await page.keyboard.press('ArrowDown');

  const headings = page.locator('.md-section h3');
  await expect(headings).toHaveText(['Check input']);
  await expect(page.locator('.md-block')).toContainText('```mermaid');

  await page.getByLabel('Details of Check input').fill('Look at the input.');
  await page.locator('#copy-md').click();
  await expect(page.locator('#copy-md')).toHaveText('Copied');
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toBe([
    '```mermaid',
    'flowchart TD',
    '  start(("Start"))',
    '  n1["#Check input"]',
    '  n2["Action"]',
    '  start --> n1',
    '  n1 --> n2',
    '  class n1 internal-link;',
    '```',
    '',
    '## Check input',
    '',
    'Look at the input.',
  ].join('\n'));

  // Keys in the details field do not change the diagram.
  await page.getByLabel('Details of Check input').press('ArrowDown');
  await expect(page.locator('.node')).toHaveCount(3);

  // A click on a heading selects the element.
  await headings.first().click();
  await expect(page.locator('.node.selected')).toHaveAttribute('data-id', 'n1');
});
