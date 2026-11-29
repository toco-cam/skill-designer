import { test, expect } from '@playwright/test';

function step(page, type, name) {
  return page.getByRole('button', { name: `${type}: ${name}. Press Enter to inspect.` });
}

async function connect(page, fromType, fromName, toType, toName) {
  await step(page, fromType, fromName).click();
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await step(page, toType, toName).click();
}

async function download(page, button) {
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: button, exact: true }).click();
  const file = await pending;
  const stream = await file.createReadStream();
  let content = '';
  for await (const chunk of stream) content += chunk.toString();
  return { name: file.suggestedFilename(), content };
}

async function chooseJson(page, content) {
  const pending = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Import JSON' }).click();
  await (await pending).setFiles({
    name: 'project.json',
    mimeType: 'application/json',
    buffer: Buffer.from(content),
  });
}

test('a new action remains editable when the flow is invalid', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '+ Action' }).click();
  await page.getByLabel('Step name').fill('Prepare');
  await page.getByLabel('Instructions').fill('Prepare the work.');
  await expect(page.getByRole('button', { name: 'action: Prepare. Press Enter to inspect.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Export skill' })).toBeDisabled();
  await page.getByLabel('Instructions').fill('Prepare and check the work.');
  await expect(page.getByLabel('Instructions')).toHaveValue('Prepare and check the work.');
});

test('steps can be moved, retyped, connected and deleted with their connections', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '+ Action' }).click();
  await page.getByLabel('Step name').fill('Work');
  await page.getByLabel('Instructions').fill('Do the work.');
  const work = step(page, 'action', 'Work');
  await work.scrollIntoViewIfNeeded();
  const before = await work.boundingBox();
  await page.mouse.move(before.x + 50, before.y + 40);
  await page.mouse.down();
  await page.mouse.move(before.x + 110, before.y + 80, { steps: 4 });
  await page.mouse.up();
  const after = await work.boundingBox();
  const canvasAfter = await page.getByLabel('Flow diagram. Use arrow keys to navigate nodes.').boundingBox();
  expect(after.x - before.x).toBeCloseTo(60, 0);
  expect(after.y - before.y).toBeCloseTo(40, 0);
  await page.reload();
  await work.scrollIntoViewIfNeeded();
  const reloaded = await work.boundingBox();
  const canvasReloaded = await page.getByLabel('Flow diagram. Use arrow keys to navigate nodes.').boundingBox();
  expect(reloaded.x - canvasReloaded.x).toBeCloseTo(after.x - canvasAfter.x, 0);
  expect(reloaded.y - canvasReloaded.y).toBeCloseTo(after.y - canvasAfter.y, 0);
  await work.click();
  await expect(page.getByLabel('Instructions')).toHaveValue('Do the work.');
  await page.getByLabel('Step type').selectOption('decision');
  await page.getByLabel('Decision prompt').fill('Is the work ready?');
  await expect(step(page, 'decision', 'Work')).toBeVisible();
  await connect(page, 'start', 'Start', 'decision', 'Work');
  await connect(page, 'decision', 'Work', 'end', 'Finish');
  await expect(page.getByRole('listitem').filter({ hasText: 'Finish' })).toBeVisible();
  await page.getByRole('button', { name: 'Delete step' }).click();
  await expect(step(page, 'decision', 'Work')).toHaveCount(0);
  await step(page, 'start', 'Start').click();
  await expect(page.getByRole('listitem').filter({ hasText: 'Work' })).toHaveCount(0);
  await step(page, 'end', 'Finish').click();
  await expect(page.getByRole('listitem').filter({ hasText: 'Work' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Export skill' })).toBeEnabled();
});

test('keyboard shortcuts author, navigate, connect, retype and remove steps', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Flow diagram. Use arrow keys to navigate nodes.').focus();
  await page.keyboard.press('a');
  await expect(page.getByLabel('Step name')).toHaveValue('Action 2');
  await step(page, 'action', 'Action 2').focus();
  await page.keyboard.press('t');
  await expect(step(page, 'decision', 'Action 2')).toBeFocused();
  await page.keyboard.press('c');
  await page.keyboard.press('ArrowLeft');
  await expect(step(page, 'end', 'Finish')).toBeFocused();
  await page.keyboard.press('c');
  await expect(page.getByRole('listitem').filter({ hasText: 'Finish' })).toBeVisible();
  await step(page, 'decision', 'Action 2').focus();
  await page.keyboard.press('Delete');
  await expect(step(page, 'decision', 'Action 2')).toHaveCount(0);
});

test('decision outcomes and loop exits control executable export', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Skill name').fill('Review flow');
  await step(page, 'start', 'Start').click();
  await page.getByRole('button', { name: 'Delete step' }).click();
  await step(page, 'action', 'Action').click();
  await page.getByRole('button', { name: 'Delete step' }).click();
  await page.getByRole('button', { name: '+ Action' }).click();
  await page.getByLabel('Step name').fill('Start');
  await page.getByLabel('Step type').selectOption('start');
  await page.getByRole('button', { name: '+ Action' }).click();
  await page.getByLabel('Step name').fill('Retry');
  await page.getByLabel('Instructions').fill('Improve the work.');
  await page.getByRole('button', { name: '+ Decision' }).click();
  await page.getByLabel('Step name').fill('Ready?');
  await page.getByLabel('Decision prompt').fill('Check the work.');

  await connect(page, 'start', 'Start', 'decision', 'Ready?');
  await connect(page, 'decision', 'Ready?', 'action', 'Retry');
  await connect(page, 'action', 'Retry', 'decision', 'Ready?');
  await step(page, 'decision', 'Ready?').click();
  await page.getByLabel('Outcome label for connection to Retry').fill('retry');
  await expect(page.getByText('Every loop needs a Decision with an outcome that exits the repeated path.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Export skill' })).toBeDisabled();

  await connect(page, 'decision', 'Ready?', 'end', 'Finish');
  await page.getByLabel('Outcome label for connection to Finish').fill('retry');
  await expect(page.getByText('Every outcome from "Ready?" needs a unique, non-empty label.')).toBeVisible();
  await page.getByLabel('Outcome label for connection to Finish').fill('ready');
  await page.getByLabel('Loop limit').fill('0');
  await expect(page.getByText('The loop limit for "Ready?" must be a positive whole number.')).toBeVisible();
  await page.getByLabel('Loop limit').fill('4');
  await expect(page.getByRole('button', { name: 'Export skill' })).toBeEnabled();

  const markdown = await download(page, 'Export skill');
  expect(markdown.name).toBe('review-flow.md');
  expect(markdown.content).toContain('Improve the work.');
  expect(markdown.content).toContain('Check the work.');
  expect(markdown.content).toContain('When "ready": go to **finish: Finish**');
  expect(markdown.content).toContain('exceeds 4 iterations');
  expect(markdown.content).toContain('If no outcome can be selected confidently, pause and ask a human; do not guess.');
  const mermaid = await download(page, 'Export Mermaid');
  expect(mermaid.content).toMatch(/^flowchart TD\n/);
  expect(mermaid.content).toContain('|ready|');
  expect(mermaid.content).toContain('Retry');
});

test('JSON export can be imported only after confirming replacement', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Skill name').fill('Original');
  await page.getByRole('button', { name: '+ Action' }).click();
  await page.getByLabel('Step name').fill('Draft work');
  await page.getByLabel('Instructions').fill('Keep this instruction.');
  const exported = await download(page, 'Export JSON');
  expect(exported.name).toBe('original.skill.json');

  await page.getByLabel('Skill name').fill('Current');
  await page.getByLabel('Step name').fill('Current work');
  await chooseJson(page, exported.content);
  const confirmation = page.getByRole('dialog');
  await expect(confirmation.getByRole('heading', { name: 'Replace the active skill?' })).toBeVisible();
  await expect(confirmation).toBeVisible();
  await confirmation.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByLabel('Skill name')).toHaveValue('Current');
  await expect(step(page, 'action', 'Current work')).toBeVisible();
  await chooseJson(page, exported.content);
  await confirmation.getByRole('button', { name: 'Replace project' }).click();
  await expect(page.getByLabel('Skill name')).toHaveValue('Original');
  await step(page, 'action', 'Draft work').click();
  await expect(page.getByLabel('Instructions')).toHaveValue('Keep this instruction.');
  await page.reload();
  await expect(page.getByLabel('Skill name')).toHaveValue('Original');
  await expect(step(page, 'action', 'Draft work')).toBeVisible();
});

test('Mermaid imports require confirmation for omissions and review before saving', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Skill name').fill('Saved original');
  const source = 'flowchart LR\n  Start([Start]) --> Work[Work]\n  Work --> Finish([Finish])\n  classDef special fill:#fff';
  async function importDraft() {
    await page.getByRole('button', { name: 'Import Mermaid' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'Bring in a flowchart' })).toBeVisible();
    await dialog.getByLabel('Mermaid source').fill(source);
    await dialog.getByRole('button', { name: 'Analyze flow' }).click();
    await expect(dialog.getByText(/Unsupported Mermaid flowchart syntax/)).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Use this draft' })).toBeDisabled();
    await dialog.getByRole('checkbox', { name: /I understand unsupported syntax/ }).check();
    await dialog.getByRole('button', { name: 'Use this draft' }).click();
    await expect(page.getByText('Review the imported steps and connections. Changes are not saved until you finish the review.')).toBeVisible();
    await expect(step(page, 'action', 'Work')).toBeVisible();
    const start = await step(page, 'start', 'Start').boundingBox();
    const work = await step(page, 'action', 'Work').boundingBox();
    const finish = await step(page, 'end', 'Finish').boundingBox();
    expect(work.y).toBeGreaterThan(start.y);
    expect(finish.y).toBeGreaterThan(work.y);
  }
  await importDraft();
  await page.reload();
  await expect(page.getByLabel('Skill name')).toHaveValue('Saved original');
  await expect(step(page, 'action', 'Work')).toHaveCount(0);
  await importDraft();
  await step(page, 'action', 'Work').click();
  await page.getByLabel('Instructions').fill('Review the imported work.');
  await page.getByRole('button', { name: 'Finish review & save' }).click();
  await page.reload();
  await step(page, 'action', 'Work').click();
  await expect(page.getByLabel('Instructions')).toHaveValue('Review the imported work.');
  await expect(page.getByRole('button', { name: 'Finish review & save' })).toBeHidden();
});
