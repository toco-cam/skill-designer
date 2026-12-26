import { test, expect } from '@playwright/test';
import { createConnection, createNode, createProject } from '../src/flow.js';

const storageKey = 'skill-designer.active-project.v1';

async function loadProject(page, project) {
  await page.addInitScript(({ key, value }) => localStorage.setItem(key, value), {
    key: storageKey,
    value: JSON.stringify(project),
  });
  await page.goto('/');
}

// Writes the project only into empty storage, so that a reload keeps the user's changes.
async function seedProject(page, project) {
  await page.addInitScript(({ key, value }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, value);
  }, { key: storageKey, value: JSON.stringify(project) });
  await page.goto('/');
}

// Start -> Action -> Finish, the smallest valid Flow.
function basicFlow() {
  const project = createProject();
  project.nodes.push(
    createNode('action', 'Action', undefined, 'action'),
    createNode('end', 'Finish', undefined, 'finish'),
  );
  project.connections.push(createConnection('start', 'action'), createConnection('action', 'finish'));
  return project;
}

function decisionFlow(outcomes, extraNodes = [], extraConnections = []) {
  const start = createNode('start', 'Start', undefined, 'start');
  const decision = createNode('decision', 'Choose a route', undefined, 'choice');
  const finish = createNode('end', 'Finish', undefined, 'finish');
  decision.details.prompt = 'Choose the next step.';
  return {
    ...createProject(),
    nodes: [start, decision, ...extraNodes, finish],
    connections: [
      createConnection('start', 'choice'),
      ...outcomes.map(([to, label], index) => createConnection(
        'choice',
        to,
        label,
        `outcome-${index + 1}`,
      )),
      ...extraConnections,
    ],
  };
}

async function screenStart(path) {
  return path.evaluate((element) => {
    const point = element.getPointAtLength(0);
    const screenPoint = new DOMPoint(point.x, point.y).matrixTransform(element.getScreenCTM());
    return { x: screenPoint.x, y: screenPoint.y };
  });
}

test('Elements use their semantic shapes', async ({ page }) => {
  await seedProject(page, basicFlow());
  await page.getByRole('button', { name: '+ Decision' }).click();
  await expect(page.getByRole('button', { name: /start: Start/ })).toHaveCSS('border-radius', /53px|50%/);
  await expect(page.getByRole('button', { name: /end: Finish/ })).toHaveCSS('border-radius', /53px|50%/);
  await expect(page.getByRole('button', { name: /start: Start/ })).toHaveCSS('background-color', 'rgb(209, 250, 223)');
  await expect(page.getByRole('button', { name: /end: Finish/ })).toHaveCSS('background-color', 'rgb(228, 231, 236)');
  const decision = page.getByRole('button', { name: /decision: Decision/ });
  expect(await decision.evaluate((element) => getComputedStyle(element, '::before').clipPath)).toContain('polygon');
  await page.keyboard.press('Tab');
  await decision.focus();
  await expect(decision).toHaveCSS('outline-style', 'solid');
});

test('keyboard controls change an Action successor and arrange the flow', async ({ page }) => {
  await seedProject(page, basicFlow());
  await page.getByRole('button', { name: '+ Action' }).click();
  await page.getByLabel('Step name').fill('Review');
  await page.getByLabel('Instructions').fill('Review the result.');
  await page.getByLabel('Next Element').selectOption({ label: 'Finish (end)' });
  await page.getByRole('button', { name: 'start: Start. Press Enter to inspect.' }).click();
  await page.getByLabel('Next Element').selectOption({ label: 'Review (action)' });
  const start = await step(page, 'start', 'Start').boundingBox();
  const review = await step(page, 'action', 'Review').boundingBox();
  const finish = await step(page, 'end', 'Finish').boundingBox();
  expect(start.y).toBeLessThan(review.y);
  expect(review.y).toBeLessThan(finish.y);
  await page.reload();
  await step(page, 'start', 'Start').click();
  await expect(page.getByLabel('Next Element').locator('option:checked')).toHaveText('Review (action)');
});

function step(page, type, name) {
  return page.getByRole('button', { name: `${type}: ${name}. Press Enter to inspect.` });
}

async function connect(page, fromType, fromName, toType, toName) {
  await step(page, fromType, fromName).click();
  if (fromType === 'decision') {
    await page.getByRole('button', { name: 'Add outcome' }).click();
    await page.getByLabel(/Outcome \d+ next Element/).last().selectOption({ label: `${toName} (${toType})` });
  } else {
    await page.getByLabel('Next Element').selectOption({ label: `${toName} (${toType})` });
  }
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

test('editor and import controls use Flow terminology', async ({ page }) => {
  await page.goto('/');
  async function expectEditorTerminology() {
    await expect(page.locator('body')).not.toContainText(/\bconnections?\b/i, { useInnerText: true });
    expect(await page.locator('body').ariaSnapshot()).not.toMatch(/\bconnections?\b/i);
  }
  await expectEditorTerminology();
  await page.getByRole('button', { name: '+ Decision' }).click();
  await page.getByRole('button', { name: 'Add outcome' }).click();
  await expectEditorTerminology();
  await page.getByRole('button', { name: 'Import Mermaid' }).click();
  await expectEditorTerminology();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Mermaid source').fill('flowchart LR\n  Start([Start]) --> Finish([Finish])');
  await dialog.getByRole('button', { name: 'Analyze flow' }).click();
  await expectEditorTerminology();
  await dialog.getByRole('button', { name: 'Use this draft' }).click();
  await expectEditorTerminology();
});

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

test('Elements can be retyped and deleted with their paths', async ({ page }) => {
  await seedProject(page, basicFlow());
  await page.getByRole('button', { name: '+ Action' }).click();
  await page.getByLabel('Step name').fill('Work');
  await page.getByLabel('Instructions').fill('Do the work.');
  const work = step(page, 'action', 'Work');
  await page.reload();
  await work.click();
  await expect(page.getByLabel('Instructions')).toHaveValue('Do the work.');
  await page.getByLabel('Step type').selectOption('decision');
  await page.getByLabel('Decision prompt').fill('Is the work ready?');
  await expect(step(page, 'decision', 'Work')).toBeVisible();
  await step(page, 'start', 'Start').click();
  await expect(page.getByLabel('Next Element').locator('option:checked')).toHaveText('Work (decision)');
  await connect(page, 'decision', 'Work', 'end', 'Finish');
  await expect(page.getByLabel('Outcome 1 next Element').locator('option:checked')).toHaveText('Action (action)');
  await expect(page.getByLabel('Outcome 2 next Element').locator('option:checked')).toHaveText('Finish (end)');
  await page.getByRole('button', { name: 'Delete step' }).click();
  await expect(step(page, 'decision', 'Work')).toHaveCount(0);
  await step(page, 'start', 'Start').click();
  await expect(page.getByLabel('Next Element').locator('option:checked')).toHaveText('Choose an Element');
  await step(page, 'end', 'Finish').click();
  await expect(page.getByRole('button', { name: 'Export skill' })).toBeDisabled();
});

test('keyboard controls author, navigate, retype and remove Elements', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Flow diagram. Use arrow keys to navigate nodes.').focus();
  await page.keyboard.press('a');
  await expect(page.getByLabel('Step name')).toHaveValue('Action 1');
  await step(page, 'action', 'Action 1').focus();
  await page.keyboard.press('t');
  await expect(step(page, 'decision', 'Action 1')).toBeFocused();
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Add outcome' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Outcome 1 next Element').locator('option'))
    .toHaveText(['Choose an Element', 'Action 1 (decision)']);
  await step(page, 'decision', 'Action 1').focus();
  await page.keyboard.press('Delete');
  await expect(step(page, 'decision', 'Action 1')).toHaveCount(0);
});

test('the Start cannot be deleted or retyped, only renamed', async ({ page }) => {
  await page.goto('/');
  const start = step(page, 'start', 'Start');
  await start.focus();
  await page.keyboard.press('Delete');
  await page.keyboard.press('t');
  await expect(start).toBeVisible();
  await start.click();
  await expect(page.getByRole('button', { name: 'Delete step' })).toHaveCount(0);
  await expect(page.getByLabel('Step type')).toHaveCount(0);
  await page.getByLabel('Step name').fill('Begin');
  await expect(step(page, 'start', 'Begin')).toBeVisible();
});

test('a new Skill becomes valid by adding Elements and retyping the last one to End', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.node-card')).toHaveCount(1);
  await expect(page.getByRole('heading', { name: 'Open points before export' })).toBeVisible();
  await expect(page.getByText('A flow must have at least one End node.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Export skill' })).toBeDisabled();
  await page.getByLabel('Flow diagram. Use arrow keys to navigate nodes.').focus();
  await page.keyboard.press('a');
  await step(page, 'action', 'Action 1').focus();
  await page.keyboard.press('a');
  await step(page, 'action', 'Action 2').focus();
  await page.keyboard.press('t');
  await page.keyboard.press('t');
  await expect(step(page, 'end', 'Action 2')).toBeVisible();
  await expect(page.locator('#validation')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Export skill' })).toBeEnabled();
  const start = await step(page, 'start', 'Start').boundingBox();
  const action = await step(page, 'action', 'Action 1').boundingBox();
  const end = await step(page, 'end', 'Action 2').boundingBox();
  expect(start.y).toBeLessThan(action.y);
  expect(action.y).toBeLessThan(end.y);
});

test('Decision outcomes can be reordered and removed with the keyboard', async ({ page }) => {
  const flow = decisionFlow([], [createNode('action', 'Action', undefined, 'action')]);
  flow.nodes.find((node) => node.id === 'choice').label = 'Decision 1';
  await seedProject(page, flow);
  await step(page, 'decision', 'Decision 1').click();
  await page.getByRole('button', { name: 'Add outcome' }).click();
  await page.getByLabel('Outcome label 1').fill('first');
  await page.getByLabel('Outcome 1 next Element').selectOption({ label: 'Action (action)' });
  await page.getByRole('button', { name: 'Add outcome' }).click();
  await page.getByLabel('Outcome label 2').fill('second');
  await page.getByLabel('Outcome 2 next Element').selectOption({ label: 'Finish (end)' });
  await page.getByRole('button', { name: 'Move outcome 2 left' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Outcome label 1')).toHaveValue('second');
  await expect(page.getByLabel('Outcome 1 next Element')).toHaveValue('finish');
  await page.reload();
  await step(page, 'decision', 'Decision 1').click();
  await expect(page.getByLabel('Outcome label 1')).toHaveValue('second');
  await page.getByRole('button', { name: 'Remove outcome 1' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Outcome label 1')).toHaveValue('first');
  await expect(page.getByLabel('Outcome label 2')).toHaveCount(0);
});

test('a valid Flow shows Decision outcomes in keyboard-controlled branch order', async ({ page }) => {
  await seedProject(page, basicFlow());
  await step(page, 'action', 'Action').click();
  await page.getByLabel('Instructions').fill('Prepare the work.');
  await page.getByRole('button', { name: '+ Decision' }).click();
  await page.getByLabel('Step name').fill('Ready?');
  await page.getByLabel('Decision prompt').fill('Choose the next action.');
  await page.getByRole('button', { name: '+ Action' }).click();
  await page.getByLabel('Step name').fill('Review');
  await page.getByLabel('Instructions').fill('Review the work.');
  await page.getByLabel('Next Element').selectOption({ label: 'Finish (end)' });
  await step(page, 'decision', 'Ready?').click();
  await page.getByRole('button', { name: '+ Action' }).click();
  await page.getByLabel('Step name').fill('Publish');
  await page.getByLabel('Instructions').fill('Publish the work.');
  await page.getByLabel('Next Element').selectOption({ label: 'Finish (end)' });
  await step(page, 'decision', 'Ready?').click();
  await expect(page.getByLabel('Outcome 1 next Element').locator('option:checked')).toHaveText('Finish (end)');
  await expect(page.getByLabel('Outcome label 2')).toHaveValue('Outcome 2');
  await expect(page.getByLabel('Outcome label 3')).toHaveValue('Outcome 3');
  await page.getByRole('button', { name: 'Remove outcome 1' }).click();
  await page.getByLabel('Outcome label 1').fill('review');
  await page.getByLabel('Outcome label 2').fill('publish');

  await expect(page.getByRole('button', { name: 'Export skill' })).toBeEnabled();
  const review = step(page, 'action', 'Review');
  const publish = step(page, 'action', 'Publish');
  await expect(page.getByText('review', { exact: true })).toBeVisible();
  await expect(page.getByText('publish', { exact: true })).toBeVisible();
  expect((await review.boundingBox()).x).toBeLessThan((await publish.boundingBox()).x);
  expect((await page.getByText('review', { exact: true }).boundingBox()).x)
    .toBeLessThan((await page.getByText('publish', { exact: true }).boundingBox()).x);
  await page.getByRole('button', { name: 'Move outcome 2 left' }).focus();
  await page.keyboard.press('Enter');
  expect((await publish.boundingBox()).x).toBeLessThan((await review.boundingBox()).x);
  expect((await page.getByText('publish', { exact: true }).boundingBox()).x)
    .toBeLessThan((await page.getByText('review', { exact: true }).boundingBox()).x);
  await expect(page.getByLabel('Outcome label 1')).toHaveValue('publish');
  const markdown = await download(page, 'Export skill');
  expect(markdown.content).toMatch(/When "review": go to \*\*node-[\w-]+: Review\*\*/);
  expect(markdown.content).toMatch(/When "publish": go to \*\*node-[\w-]+: Publish\*\*/);
});

test('Loop paths use separate dashed routes outside the Elements', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '+ Action' }).click();
  await page.getByRole('button', { name: '+ Decision' }).click();
  await page.getByRole('button', { name: 'Add outcome' }).click();
  await page.getByLabel('Outcome 1 next Element').selectOption({ label: 'Decision 1 (decision)' });
  await page.getByRole('button', { name: 'Add outcome' }).click();
  await page.getByLabel('Outcome 2 next Element').selectOption({ label: 'Action 1 (action)' });
  const loops = page.locator('svg .edge-path.is-loop');
  await expect(loops).toHaveCount(2);
  await expect(loops.first()).toHaveCSS('stroke-dasharray', '6px, 4px');
  const first = await loops.nth(0).boundingBox();
  const second = await loops.nth(1).boundingBox();
  const nodes = await page.locator('.node-card').all();
  const rightEdge = Math.max(...await Promise.all(nodes.map(async (node) => {
    const box = await node.boundingBox();
    return box.x + box.width;
  })));
  expect(first.x + first.width).toBeGreaterThan(rightEdge);
  expect(second.x + second.width).toBeGreaterThan(first.x + first.width);
  expect(first.height).toBeGreaterThan(0);
});

test('a direct branch to a rejoining Element does not cross the other branch', async ({ page }) => {
  const first = createNode('action', 'First branch', undefined, 'first');
  first.details.instructions = 'Perform the first branch.';
  const shared = createNode('action', 'Shared successor', undefined, 'shared');
  shared.details.instructions = 'Continue after either branch.';
  const project = decisionFlow(
    [['first', 'work'], ['shared', 'skip']],
    [first, shared],
    [
      createConnection('first', 'shared'),
      createConnection('shared', 'finish'),
    ],
  );
  await loadProject(page, project);

  const firstCard = await page.locator('[data-node-id="first"]').boundingBox();
  const sharedCard = await page.locator('[data-node-id="shared"]').boundingBox();
  expect(sharedCard.x).not.toBe(firstCard.x);

  const crossesFirstBranch = await page.locator(
    'svg .edge-path[data-from="choice"][data-to="shared"]',
  ).evaluate((path) => {
    const card = document.querySelector('[data-node-id="first"]').getBoundingClientRect();
    const matrix = path.getScreenCTM();
    const length = path.getTotalLength();
    return Array.from({ length: 41 }, (_, index) => {
      const point = path.getPointAtLength(length * index / 40);
      return new DOMPoint(point.x, point.y).matrixTransform(matrix);
    }).some((point) => point.x >= card.left && point.x <= card.right
      && point.y >= card.top && point.y <= card.bottom);
  });
  expect(crossesFirstBranch).toBe(false);
});

test('reordering a self-loop outcome changes its visual branch order', async ({ page }) => {
  const project = decisionFlow([['choice', 'repeat'], ['finish', 'done']]);
  await loadProject(page, project);
  const loop = page.locator('svg .edge-path[data-from="choice"][data-to="choice"]');
  const exit = page.locator('svg .edge-path[data-from="choice"][data-to="finish"]');
  const loopBefore = await screenStart(loop);
  const exitBefore = await screenStart(exit);
  expect(loopBefore.x).toBeLessThan(exitBefore.x);

  await page.locator('[data-node-id="choice"]').click();
  await page.getByRole('button', { name: 'Move outcome 2 left' }).click();

  const loopAfter = await screenStart(loop);
  const exitAfter = await screenStart(exit);
  expect(loopAfter.x).toBeGreaterThan(exitAfter.x);
});

test('Decision connectors follow the rendered height of a tall node', async ({ page }) => {
  const work = createNode('action', 'First branch', undefined, 'first');
  work.details.instructions = 'Perform the first branch.';
  const project = decisionFlow(
    [['first', 'work'], ['finish', 'finish']],
    [work],
    [
      createConnection('first', 'finish'),
    ],
  );
  const decision = project.nodes.find(({ id }) => id === 'choice');
  decision.label = 'A decision with a deliberately long title that wraps onto several lines';
  decision.details.prompt = 'A long prompt that explains the full decision context and makes the rendered diamond taller than its minimum height.';
  await loadProject(page, project);

  const card = await page.locator('[data-node-id="choice"]').boundingBox();
  expect(card.height).toBeGreaterThan(106);
  const start = await screenStart(page.locator(
    'svg .edge-path[data-from="choice"][data-to="first"]',
  ));
  expect(start.x).toBeCloseTo(card.x + card.width / 3, 0);
  expect(start.y).toBeCloseTo(card.y + card.height * 5 / 6, 0);
});

test('decision outcomes and loop exits control executable export', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Skill name').fill('Review flow');
  await page.getByRole('button', { name: '+ Decision' }).click();
  await page.getByLabel('Step name').fill('Ready?');
  await page.getByLabel('Decision prompt').fill('Check the work.');
  await page.getByRole('button', { name: '+ Action' }).click();
  await page.getByLabel('Step name').fill('Retry');
  await page.getByLabel('Instructions').fill('Improve the work.');
  await page.getByLabel('Next Element').selectOption({ label: 'Ready? (decision)' });
  await step(page, 'decision', 'Ready?').click();
  await page.getByLabel('Outcome label 1').fill('retry');
  await expect(page.getByText('Every loop needs a Decision with an outcome that exits the repeated path.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Export skill' })).toBeDisabled();

  await page.getByRole('button', { name: '+ Action' }).click();
  await page.getByLabel('Step name').fill('Finish');
  await page.getByLabel('Step type').selectOption('end');
  await step(page, 'decision', 'Ready?').click();
  await page.getByLabel('Outcome label 2').fill('retry');
  await expect(page.getByText('Every outcome from "Ready?" needs a unique, non-empty label.')).toBeVisible();
  await page.getByLabel('Outcome label 2').fill('ready');
  await page.getByLabel('Loop limit').fill('0');
  await expect(page.getByText('The loop limit for "Ready?" must be a positive whole number.')).toBeVisible();
  await page.getByLabel('Loop limit').fill('4');
  await expect(page.getByRole('button', { name: 'Export skill' })).toBeEnabled();

  const loop = page.locator('svg .edge-path.is-loop');
  await expect(loop).toHaveCount(1);
  await expect(loop).toHaveCSS('stroke-dasharray', '6px, 4px');
  await expect(page.getByText('retry', { exact: true })).toBeVisible();
  await expect(page.getByText('ready', { exact: true })).toBeVisible();
  const loopBox = await loop.boundingBox();
  const decisionBox = await step(page, 'decision', 'Ready?').boundingBox();
  const retryBox = await step(page, 'action', 'Retry').boundingBox();
  const finishBox = await step(page, 'end', 'Finish').boundingBox();
  expect(loopBox.x + loopBox.width).toBeGreaterThan(Math.max(
    decisionBox.x + decisionBox.width,
    retryBox.x + retryBox.width,
    finishBox.x + finishBox.width,
  ));
  expect(finishBox.y).toBeGreaterThan(decisionBox.y);

  const markdown = await download(page, 'Export skill');
  expect(markdown.name).toBe('review-flow.md');
  expect(markdown.content).toContain('Improve the work.');
  expect(markdown.content).toContain('Check the work.');
  expect(markdown.content).toMatch(/When "ready": go to \*\*node-[\w-]+: Finish\*\*/);
  expect(markdown.content).toContain('exceeds 4 iterations');
  expect(markdown.content).toContain('If no outcome can be selected confidently, pause and ask a human; do not guess.');
  const mermaid = await download(page, 'Export Mermaid');
  expect(mermaid.content).toMatch(/^flowchart TD\n/);
  expect(mermaid.content).toContain('|ready|');
  expect(mermaid.content).toContain('Retry');
  expect(mermaid.content).toContain('  class start startEl');
  expect(mermaid.content).toMatch(/  class node-[\w-]+ endEl/);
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
  const source = 'flowchart LR\n  Start([Start]) --> Work[Work]\n  Work --> Finish([Finish])\n  click Work href "https://example.com"';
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
    await expect(page.getByText('Review the imported Elements and paths. Changes are not saved until you finish the review.')).toBeVisible();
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
