import {
  buildMarkdown,
  createConnection,
  createProject,
  insertElementAfter,
  downloadText,
  layoutProject,
  loadProject,
  normalizeProject,
  parseMermaid,
  saveProject,
  toMermaid,
  validateProject,
} from './flow.js';

const $ = (selector) => document.querySelector(selector);
const canvas = $('#flow-canvas');
const nodesLayer = $('#nodes');
const connectionsSvg = $('#connections');
const inspector = $('#inspector');
const validationPanel = $('#validation');
const validationList = $('#validation-list');
const statusElement = $('#save-status');
const mermaidDialog = $('#mermaid-dialog');
const messageDialog = $('#message-dialog');
const svgNamespace = 'http://www.w3.org/2000/svg';

let project;
let selectedNodeId;
let importNeedsReview = false;
let importAnalysis;
let saveTimer;

try {
  project = loadProject();
} catch (error) {
  project = createProject();
  setStatus(`Saved project could not be loaded: ${error.message}`);
}
layoutProject(project);

function setStatus(message) {
  statusElement.textContent = message;
  if (!message) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    statusElement.textContent = '';
  }, 2800);
}

function persistProject() {
  if (importNeedsReview) return;
  try {
    saveProject(project);
    setStatus('Saved in this browser');
  } catch (error) {
    setStatus(`Could not save: ${error.message}`);
  }
}

function htmlElement(tagName, className, text) {
  const element = document.createElement(tagName);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function getNode(nodeId) {
  return project.nodes.find((node) => node.id === nodeId);
}

function visibleText(node) {
  if (node.type === 'action') return node.details.instructions.trim();
  if (node.type === 'decision') return node.details.prompt.trim();
  return '';
}

function renderConnections(maxX, maxY) {
  connectionsSvg.setAttribute('viewBox', `0 0 ${maxX} ${maxY}`);
  connectionsSvg.setAttribute('width', String(maxX));
  connectionsSvg.setAttribute('height', String(maxY));
  connectionsSvg.replaceChildren();

  const outgoing = new Map(project.nodes.map((node) => [
    node.id,
    project.connections.filter((connection) => connection.from === node.id),
  ]));
  let loopIndex = 0;
  for (const connection of project.connections) {
    const source = getNode(connection.from);
    const target = getNode(connection.to);
    if (!source || !target) continue;

    const sourceCard = nodesLayer.querySelector(`[data-node-id="${CSS.escape(source.id)}"]`);
    const targetCard = nodesLayer.querySelector(`[data-node-id="${CSS.escape(target.id)}"]`);
    if (!sourceCard || !targetCard) continue;
    const sourceOutcomes = outgoing.get(source.id);
    const outcomeIndex = sourceOutcomes.findIndex(({ id }) => id === connection.id);
    const outcomePosition = (outcomeIndex + 1) / (sourceOutcomes.length + 1);
    const sourceX = source.type === 'decision'
      ? sourceCard.offsetWidth * outcomePosition
      : sourceCard.offsetWidth / 2;
    const sourceY = source.type === 'decision'
      ? sourceCard.offsetHeight * (0.5 + Math.min(outcomePosition, 1 - outcomePosition))
      : sourceCard.offsetHeight;
    const startX = source.position.x + sourceX;
    const startY = source.position.y + sourceY;
    const endX = target.position.x + targetCard.offsetWidth / 2;
    const endY = target.position.y;
    let pathData;
    const isLoop = target.position.y <= source.position.y;
    let labelX = (startX + endX) / 2;
    let labelY = (startY + endY) / 2 - 7;

    if (isLoop) {
      const outsideX = Math.max(...project.nodes.map((node) => {
        const card = nodesLayer.querySelector(`[data-node-id="${CSS.escape(node.id)}"]`);
        return node.position.x + (card?.offsetWidth ?? 0);
      })) + 40 + loopIndex * 25;
      loopIndex += 1;
      const sourceY = startY + 20;
      const targetY = endY - 20;
      pathData = `M ${startX} ${startY} V ${sourceY} H ${outsideX} V ${targetY} H ${endX} V ${endY}`;
      labelX = outsideX;
      labelY = (sourceY + targetY) / 2;
    } else if (source.type === 'decision' && target.position.x > source.position.x) {
      const clearanceY = source.position.y + sourceCard.offsetHeight + 12;
      const routeX = source.position.x + sourceCard.offsetWidth + 20;
      const targetApproachY = endY - 20;
      pathData = `M ${startX} ${startY} V ${clearanceY} H ${routeX} V ${targetApproachY} H ${endX} V ${endY}`;
      labelX = routeX;
      labelY = (clearanceY + targetApproachY) / 2;
    } else {
      const bendY = (startY + endY) / 2;
      pathData = `M ${startX} ${startY} C ${startX} ${bendY}, ${endX} ${bendY}, ${endX} ${endY}`;
    }

    const path = document.createElementNS(svgNamespace, 'path');
    path.setAttribute('d', pathData);
    path.setAttribute('class', `edge-path${isLoop ? ' is-loop' : ''}`);
    path.dataset.from = connection.from;
    path.dataset.to = connection.to;
    path.setAttribute('marker-end', 'url(#arrowhead)');
    connectionsSvg.append(path);

    if (connection.label.trim()) {
      const label = document.createElementNS(svgNamespace, 'text');
      label.setAttribute('class', 'edge-label');
      label.setAttribute('x', String(labelX));
      label.setAttribute('y', String(labelY));
      label.textContent = connection.label;
      connectionsSvg.append(label);
    }
  }

  const marker = document.createElementNS(svgNamespace, 'defs');
  const arrowhead = document.createElementNS(svgNamespace, 'marker');
  arrowhead.id = 'arrowhead';
  arrowhead.setAttribute('markerWidth', '8');
  arrowhead.setAttribute('markerHeight', '8');
  arrowhead.setAttribute('refX', '6');
  arrowhead.setAttribute('refY', '3');
  arrowhead.setAttribute('orient', 'auto');
  const arrowPath = document.createElementNS(svgNamespace, 'path');
  arrowPath.setAttribute('d', 'M0,0 L0,6 L6,3 z');
  arrowPath.setAttribute('fill', '#95a9ae');
  arrowhead.append(arrowPath);
  marker.append(arrowhead);
  connectionsSvg.prepend(marker);
}

function renderCanvas() {
  const focusedNodeId = document.activeElement?.dataset?.nodeId;
  nodesLayer.replaceChildren();
  for (const node of project.nodes) {
    const card = htmlElement('button', 'node-card');
    card.type = 'button';
    card.dataset.nodeId = node.id;
    card.dataset.type = node.type;
    card.style.left = `${node.position.x}px`;
    card.style.top = `${node.position.y}px`;
    card.classList.toggle('is-selected', node.id === selectedNodeId);
    card.setAttribute('aria-label', `${node.type}: ${node.label}. Press Enter to inspect.`);

    const topLine = htmlElement('span', 'node-topline');
    topLine.append(
      htmlElement('span', 'node-type', node.type),
      htmlElement('span', 'node-id', node.id),
    );
    card.append(topLine, htmlElement('span', 'node-label', node.label || 'Untitled step'));
    const summary = visibleText(node);
    if (summary) {
      card.append(htmlElement('span', 'node-summary', summary));
    }
    nodesLayer.append(card);
  }

  const cards = [...nodesLayer.querySelectorAll('.node-card')];
  const maxX = Math.max(740, ...cards.map((card) => (
    Number.parseFloat(card.style.left) + card.offsetWidth + 40 + project.connections.length * 25
  )));
  const maxY = Math.max(470, ...cards.map((card) => (
    Number.parseFloat(card.style.top) + card.offsetHeight + 55
  )));
  canvas.style.width = `${maxX}px`;
  canvas.style.height = `${maxY}px`;
  renderConnections(maxX, maxY);

  $('#node-count').textContent = `${project.nodes.length} ${project.nodes.length === 1 ? 'Element' : 'Elements'}`;
  $('#empty-hint').hidden = project.nodes.length !== 0;
  if (focusedNodeId) {
    nodesLayer.querySelector(`[data-node-id="${CSS.escape(focusedNodeId)}"]`)?.focus({ preventScroll: true });
  }
}

function renderInspector() {
  inspector.replaceChildren();
  const node = getNode(selectedNodeId);
  if (!node) {
    const empty = htmlElement('div', 'inspector-empty');
    empty.append(
      htmlElement('div', 'inspector-icon', '✳'),
      htmlElement('p', 'eyebrow', 'STEP INSPECTOR'),
      htmlElement('h2', '', 'Details live here'),
      htmlElement('p', '', 'Choose a step on the canvas to edit its instructions, prompt, or outcomes.'),
    );
    empty.children[2].id = 'inspector-title';
    inspector.append(empty);
    return;
  }

  const header = htmlElement('div', 'inspector-header');
  const heading = document.createElement('div');
  heading.append(htmlElement('p', 'eyebrow', 'STEP INSPECTOR'));
  const title = htmlElement('h2', '', node.label || 'Untitled step');
  title.id = 'inspector-title';
  title.tabIndex = -1;
  heading.append(title);
  header.append(heading);
  inspector.append(header);

  const fields = htmlElement('div', 'inspector-fields');
  fields.append(textField('Step name', 'label', node.label, { placeholder: 'Give this step a clear name' }));

  if (node.type === 'action') {
    fields.append(textAreaField(
      'Instructions',
      'instructions',
      node.details.instructions,
      'Write the steps an agent should perform. Markdown, links, and code blocks are supported.',
      'Describe the action clearly…',
    ));
  }

  if (node.type === 'decision') {
    fields.append(textAreaField(
      'Decision prompt',
      'prompt',
      node.details.prompt,
      'Describe the condition and how the executor should choose an outcome.',
      'What should the executor evaluate?',
      true,
    ));

    fields.append(textField(
      'Loop limit',
      'loopLimit',
      node.details.loopLimit,
      {
        type: 'number',
        min: '1',
        placeholder: 'No limit',
        hint: 'Optional. If reached, the executor pauses and asks a human.',
      },
    ));
  }

  const outgoing = project.connections.filter((edge) => edge.from === node.id);
  if (node.type === 'start' || node.type === 'action') {
    fields.append(targetField('Next Element', outgoing[0], node));
    for (const edge of outgoing.slice(1)) {
      const extra = htmlElement('div', 'outcomes');
      extra.append(targetField('Additional path', edge, node), pathButton('Remove path', 'remove', edge.id));
      fields.append(extra);
    }
  } else if (node.type === 'decision') {
    const outcomes = htmlElement('div', 'outcomes');
    outcomes.append(htmlElement('p', 'outcomes-heading', 'Decision outcomes'));
    outgoing.forEach((edge, index) => {
      const row = htmlElement('div', 'outcomes');
      row.append(
        textField(`Outcome label ${index + 1}`, 'outcome', edge.label, {
          'data-connection-id': edge.id,
        }),
        targetField(`Outcome ${index + 1} next Element`, edge, node),
      );
      const controls = htmlElement('div', 'outcome-controls');
      const up = pathButton(`Move outcome ${index + 1} left`, 'up', edge.id);
      const down = pathButton(`Move outcome ${index + 1} right`, 'down', edge.id);
      up.disabled = index === 0;
      down.disabled = index === outgoing.length - 1;
      controls.append(up, down, pathButton(`Remove outcome ${index + 1}`, 'remove', edge.id));
      row.append(controls);
      outcomes.append(row);
    });
    const add = htmlElement('button', 'button', 'Add outcome');
    add.type = 'button';
    add.dataset.addOutcome = node.id;
    outcomes.append(add);
    fields.append(outcomes);
  } else if (outgoing.length) {
    const paths = htmlElement('div', 'outcomes');
    paths.append(htmlElement('p', 'outcomes-heading', 'End cannot have outgoing paths.'));
    outgoing.forEach((edge) => {
      paths.append(targetField('Outgoing path', edge, node), pathButton('Remove path', 'remove', edge.id));
    });
    fields.append(paths);
  }

  inspector.append(fields);
  const footer = htmlElement('div', 'inspector-footer');
  if (node.type !== 'start') {
    footer.append(selectField(node.type, true));
    const deleteButton = htmlElement('button', 'button delete-button', 'Delete step');
    deleteButton.type = 'button';
    deleteButton.dataset.deleteNode = node.id;
    footer.append(deleteButton);
    inspector.append(footer);
  }
}

function targetField(labelText, edge, source) {
  const label = htmlElement('label', 'field-label');
  label.append(htmlElement('span', '', labelText));
  const select = document.createElement('select');
  select.dataset.field = 'target';
  if (edge) select.dataset.connectionId = edge.id;
  const empty = document.createElement('option');
  empty.value = '';
  empty.textContent = 'Choose an Element';
  select.append(empty);
  if (edge?.to && !getNode(edge.to)) {
    const missing = document.createElement('option');
    missing.value = edge.to;
    missing.textContent = `Missing Element (${edge.to})`;
    select.append(missing);
  }
  // Keep a current target that breaks a rule, so that the user can see it and change it.
  const candidates = project.nodes.filter((candidate) => candidate.id === edge?.to
    || (candidate.type !== 'start' && !(source.type === 'start' && candidate.type === 'end')));
  for (const candidate of candidates) {
    const option = document.createElement('option');
    option.value = candidate.id;
    option.textContent = `${candidate.label} (${candidate.type})`;
    select.append(option);
  }
  select.value = edge?.to ?? '';
  label.append(select);
  return label;
}

function pathButton(label, action, id) {
  const button = htmlElement('button', 'button', label);
  button.type = 'button';
  button.dataset.pathAction = action;
  button.dataset.connectionId = id;
  return button;
}

function textInput(label, key, value, attributes = {}) {
  const input = document.createElement('input');
  input.type = attributes.type ?? 'text';
  input.value = value ?? '';
  input.dataset.field = key;
  if (attributes.placeholder) input.placeholder = attributes.placeholder;
  if (attributes.min) input.min = attributes.min;
  if (attributes['data-connection-id']) input.dataset.connectionId = attributes['data-connection-id'];
  if (attributes['aria-label']) input.setAttribute('aria-label', attributes['aria-label']);
  return input;
}

function textField(labelText, key, value, options = {}) {
  const label = htmlElement('label', 'field-label');
  label.append(htmlElement('span', '', labelText));
  const input = textInput(labelText, key, value, options);
  if (options.placeholder) input.placeholder = options.placeholder;
  if (options.hint) input.dataset.hint = options.hint;
  label.append(input);
  if (options.hint) label.append(htmlElement('span', 'field-hint', options.hint));
  return label;
}

function textAreaField(labelText, key, value, hint, placeholder, short = false) {
  const label = htmlElement('label', 'field-label');
  label.append(htmlElement('span', '', labelText));
  const textarea = document.createElement('textarea');
  textarea.value = value ?? '';
  textarea.placeholder = placeholder;
  textarea.dataset.field = key;
  if (short) textarea.className = 'short-textarea';
  label.append(textarea, htmlElement('span', 'field-hint', hint));
  return label;
}

function selectField(selectedType, compact = false) {
  const label = document.createElement('label');
  label.className = compact ? 'sr-only' : 'field-label';
  const caption = htmlElement('span', '', 'Step type');
  const select = document.createElement('select');
  select.dataset.field = 'type';
  select.className = compact ? 'type-select' : '';
  for (const type of ['action', 'decision', 'end']) {
    const option = document.createElement('option');
    option.value = type;
    option.textContent = type[0].toUpperCase() + type.slice(1);
    option.selected = type === selectedType;
    select.append(option);
  }
  label.append(caption, select);
  return label;
}

function renderValidation() {
  const issues = validateProject(project);
  validationPanel.hidden = issues.length === 0;
  validationList.replaceChildren();
  $('#validation-count').textContent = `${issues.length} ${issues.length === 1 ? 'hint' : 'hints'}`;
  $('#export-markdown').disabled = issues.length > 0;
  for (const issue of issues) {
    const item = htmlElement('li');
    if (issue.nodeId) {
      const button = htmlElement('button', 'validation-link', issue.message);
      button.type = 'button';
      button.dataset.selectNode = issue.nodeId;
      item.append(button);
    } else {
      item.textContent = issue.message;
    }
    validationList.append(item);
  }
}

function render({ focusNodeId } = {}) {
  renderCanvas();
  renderInspector();
  renderValidation();
  $('#save-import').hidden = !importNeedsReview;
  $('#import-review-banner').hidden = !importNeedsReview;
  if (focusNodeId) {
    nodesLayer.querySelector(`[data-node-id="${CSS.escape(focusNodeId)}"]`)?.focus({ preventScroll: true });
  }
}

function updateNodeField(node, field, value) {
  if (field === 'label') node.label = value;
  else if (field === 'type') node.type = value;
  else if (field === 'instructions' || field === 'prompt' || field === 'loopLimit') {
    node.details[field] = value;
  }
}

function addNode(type) {
  let node;
  try {
    node = insertElementAfter(project, selectedNodeId, type);
  } catch (error) {
    setStatus(error.message);
    return;
  }
  selectedNodeId = node.id;
  layoutProject(project);
  persistProject();
  render({ focusNodeId: node.id });
  $('#inspector-title')?.focus({ preventScroll: true });
}

function deleteNode(nodeId) {
  if (getNode(nodeId)?.type === 'start') {
    setStatus('The Start cannot be deleted. You can rename it.');
    return;
  }
  project.nodes = project.nodes.filter((node) => node.id !== nodeId);
  project.connections = project.connections.filter(
    (connection) => connection.from !== nodeId && connection.to !== nodeId,
  );
  if (selectedNodeId === nodeId) selectedNodeId = undefined;
  layoutProject(project);
  persistProject();
  render();
}

function deleteSelectedNode() {
  if (!selectedNodeId) return;
  deleteNode(selectedNodeId);
  $('#flow-canvas').focus({ preventScroll: true });
}

function directionalNeighbor(nodeId, direction) {
  const current = getNode(nodeId);
  if (!current) return undefined;
  const candidates = project.nodes.filter((node) => node.id !== nodeId);
  const vectors = {
    ArrowRight: [1, 0],
    ArrowLeft: [-1, 0],
    ArrowDown: [0, 1],
    ArrowUp: [0, -1],
  };
  const [dx, dy] = vectors[direction];
  const positioned = candidates
    .map((node) => {
      const x = node.position.x - current.position.x;
      const y = node.position.y - current.position.y;
      const forward = x * dx + y * dy;
      const cross = Math.abs(x * dy - y * dx);
      return { node, forward, cross };
    })
    .filter((candidate) => candidate.forward > 0)
    .sort((left, right) => (left.cross + left.forward * 0.18) - (right.cross + right.forward * 0.18));
  if (positioned.length) return positioned[0].node;

  const connectedIds = project.connections
    .filter((connection) => direction === 'ArrowRight'
      ? connection.from === nodeId
      : direction === 'ArrowLeft'
        ? connection.to === nodeId
        : false)
    .map((connection) => direction === 'ArrowRight' ? connection.to : connection.from);
  return candidates.find((node) => connectedIds.includes(node.id))
    ?? candidates.sort((left, right) => left.position.y - right.position.y)[0];
}

function handleKeyboard(event) {
  const target = event.target;
  const isEditing = target instanceof HTMLInputElement
    || target instanceof HTMLTextAreaElement
    || target instanceof HTMLSelectElement
    || target.isContentEditable;
  if (isEditing) {
    return;
  }
  if (!canvas.contains(target)) return;

  if (event.key.startsWith('Arrow') && selectedNodeId) {
    const next = directionalNeighbor(selectedNodeId, event.key);
    if (next) {
      event.preventDefault();
      selectedNodeId = next.id;
      render({ focusNodeId: next.id });
    }
    return;
  }

  if (event.key.toLowerCase() === 'a') {
    event.preventDefault();
    addNode('action');
  } else if (event.key.toLowerCase() === 'd') {
    event.preventDefault();
    addNode('decision');
  } else if (event.key.toLowerCase() === 't' && selectedNodeId) {
    event.preventDefault();
    const node = getNode(selectedNodeId);
    if (!node || node.type === 'start') return;
    const cycle = ['action', 'decision', 'end'];
    node.type = cycle[(cycle.indexOf(node.type) + 1) % cycle.length];
    layoutProject(project);
    persistProject();
    render({ focusNodeId: node.id });
  } else if ((event.key === 'Delete' || event.key === 'Backspace') && selectedNodeId) {
    event.preventDefault();
    deleteSelectedNode();
  }
}

function showConfirm(title, copy, confirmLabel = 'Continue') {
  $('#message-title').textContent = title;
  $('#message-copy').textContent = copy;
  $('#message-confirm').textContent = confirmLabel;
  messageDialog.showModal();
  return new Promise((resolve) => {
    messageDialog.addEventListener('close', () => {
      resolve(messageDialog.returnValue === 'confirm');
    }, { once: true });
  });
}

function exportJson() {
  downloadText(
    `${safeFilename(project.name)}.skill.json`,
    `${JSON.stringify(project, null, 2)}\n`,
    'application/json;charset=utf-8',
  );
}

function safeFilename(name) {
  return (name || 'skill').trim().replace(/[^a-z0-9-_]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'skill';
}

function handleInspectorInput(event) {
  const field = event.target.dataset.field;
  const node = getNode(selectedNodeId);
  if (!field || !node || field === 'target' || field === 'type') return;

  if (field === 'outcome') {
    const connection = project.connections.find((edge) => edge.id === event.target.dataset.connectionId);
    if (!connection) return;
    connection.label = event.target.value;
  } else {
    updateNodeField(node, field, event.target.value);
  }
  persistProject();
  renderCanvas();
  renderValidation();
}

$('#new-action').addEventListener('click', () => addNode('action'));
$('#new-decision').addEventListener('click', () => addNode('decision'));
$('#empty-add-action').addEventListener('click', () => addNode('action'));
$('#auto-layout').addEventListener('click', () => {
  layoutProject(project);
  persistProject();
  render();
  setStatus('Flow arranged.');
});

$('#project-name').value = project.name;
$('#project-name').addEventListener('input', (event) => {
  project.name = event.target.value;
  persistProject();
});

$('#export-json').addEventListener('click', exportJson);
$('#export-mermaid').addEventListener('click', () => {
  downloadText(`${safeFilename(project.name)}.mmd`, `${toMermaid(project)}\n`);
});
$('#export-markdown').addEventListener('click', () => {
  try {
    downloadText(`${safeFilename(project.name)}.md`, buildMarkdown(project));
  } catch (error) {
    setStatus(error.message);
  }
});

$('#import-json').addEventListener('click', () => $('#json-file').click());
$('#json-file').addEventListener('change', async (event) => {
  const [file] = event.target.files;
  event.target.value = '';
  if (!file) return;

  try {
    const imported = normalizeProject(JSON.parse(await file.text()));
    const accepted = await showConfirm(
      'Replace the active skill?',
      'Importing this project replaces the current in-memory flow and its browser-saved project.',
      'Replace project',
    );
    if (!accepted) return;
    project = imported;
    layoutProject(project);
    selectedNodeId = undefined;
    importNeedsReview = false;
    $('#project-name').value = project.name;
    persistProject();
    render();
    setStatus('Project imported.');
  } catch (error) {
    setStatus(`Import failed: ${error.message}`);
  }
});

$('#import-mermaid').addEventListener('click', () => {
  importAnalysis = undefined;
  $('#mermaid-source').value = '';
  $('#mermaid-report').replaceChildren();
  $('#mermaid-confirm-wrap').hidden = true;
  $('#mermaid-confirm').checked = false;
  $('#use-mermaid').disabled = true;
  mermaidDialog.showModal();
});

$('#analyze-mermaid').addEventListener('click', () => {
  const source = $('#mermaid-source').value;
  importAnalysis = parseMermaid(source);
  const report = $('#mermaid-report');
  report.replaceChildren();

  const summary = htmlElement(
    'p',
    'report-summary',
    `${importAnalysis.project.nodes.length} Elements and ${importAnalysis.project.connections.length} paths recognized.`,
  );
  report.append(summary);

  const findings = [
    ...importAnalysis.unsupported.map((item) => `Line ${item.line}: ${item.reason}${item.text ? ` (${item.text})` : ''}`),
    ...importAnalysis.inferenceIssues.map((item) => item.message),
  ];
  if (findings.length) {
    const list = htmlElement('ul', 'report-list');
    findings.forEach((finding) => list.append(htmlElement('li', '', finding)));
    report.append(list);
  } else {
    report.append(htmlElement('p', 'report-summary', 'No unsupported syntax or ambiguous node types were found.'));
  }

  const hasUnsupported = importAnalysis.unsupported.length > 0;
  $('#mermaid-confirm-wrap').hidden = !hasUnsupported;
  $('#mermaid-confirm').checked = false;
  $('#use-mermaid').disabled = hasUnsupported;
  if (!hasUnsupported) $('#use-mermaid').disabled = false;
});

$('#mermaid-confirm').addEventListener('change', () => {
  $('#use-mermaid').disabled = !importAnalysis
    || (importAnalysis.unsupported.length > 0 && !$('#mermaid-confirm').checked);
});

$('#use-mermaid').addEventListener('click', () => {
  if (!importAnalysis) return;
  if (importAnalysis.unsupported.length && !$('#mermaid-confirm').checked) return;

  project = importAnalysis.project;
  layoutProject(project);
  selectedNodeId = undefined;
  importNeedsReview = true;
  $('#project-name').value = project.name;
  mermaidDialog.close();
  render();
  setStatus('Draft loaded. Review it before saving.');
});

$('#save-import').addEventListener('click', () => {
  importNeedsReview = false;
  persistProject();
  render();
  setStatus('Reviewed flow saved in this browser.');
});

nodesLayer.addEventListener('click', (event) => {
  const card = event.target.closest('.node-card');
  if (!card) return;
  const nodeId = card.dataset.nodeId;
  selectedNodeId = nodeId;
  render();
  $('#inspector-title')?.focus({ preventScroll: true });
});

inspector.addEventListener('input', handleInspectorInput);
inspector.addEventListener('change', (event) => {
  const node = getNode(selectedNodeId);
  if (!node) return;
  const field = event.target.dataset.field;
  let targetId = event.target.dataset.connectionId;
  if (field === 'type') {
    updateNodeField(node, field, event.target.value);
  } else if (field === 'target') {
    const edge = project.connections.find((item) => item.id === event.target.dataset.connectionId);
    if (edge) {
      if (!event.target.value && node.type !== 'decision') {
        project.connections = project.connections.filter((item) => item !== edge);
      } else {
        edge.to = event.target.value;
      }
    } else if (event.target.value) {
      const newEdge = createConnection(node.id, event.target.value);
      project.connections.push(newEdge);
      targetId = newEdge.id;
    }
  } else return;
  layoutProject(project);
  persistProject();
  render();
  if (field === 'type') $('#inspector-title')?.focus({ preventScroll: true });
  else (inspector.querySelector(`[data-field="target"][data-connection-id="${CSS.escape(targetId ?? '')}"]`)
    ?? inspector.querySelector('[data-field="target"]'))?.focus();
});

inspector.addEventListener('click', (event) => {
  const deleteButton = event.target.closest('[data-delete-node]');
  if (deleteButton) {
    deleteNode(deleteButton.dataset.deleteNode);
    return;
  }
  const add = event.target.closest('[data-add-outcome]');
  const button = event.target.closest('[data-path-action]');
  if (!add && !button) return;
  if (add) {
    project.connections.push(createConnection(add.dataset.addOutcome, ''));
  } else {
    const index = project.connections.findIndex((edge) => edge.id === button.dataset.connectionId);
    if (index < 0) return;
    if (button.dataset.pathAction === 'remove') {
      project.connections.splice(index, 1);
    } else {
      const direction = button.dataset.pathAction === 'up' ? -1 : 1;
      const source = project.connections[index].from;
      let other = index + direction;
      while (other >= 0 && other < project.connections.length && project.connections[other].from !== source) {
        other += direction;
      }
      if (other < 0 || other >= project.connections.length) return;
      [project.connections[index], project.connections[other]] = [project.connections[other], project.connections[index]];
    }
  }
  layoutProject(project);
  persistProject();
  render();
  if (add) inspector.querySelector('[data-add-outcome]')?.focus();
  else (inspector.querySelector(`[data-path-action="${button.dataset.pathAction}"][data-connection-id="${CSS.escape(button.dataset.connectionId)}"]:not(:disabled)`)
    ?? inspector.querySelector(`[data-field="target"][data-connection-id="${CSS.escape(button.dataset.connectionId)}"]`)
    ?? inspector.querySelector('[data-add-outcome]')
    ?? inspector.querySelector('[data-field="target"]'))?.focus();
});

validationList.addEventListener('click', (event) => {
  const button = event.target.closest('[data-select-node]');
  if (!button) return;
  selectedNodeId = button.dataset.selectNode;
  render({ focusNodeId: selectedNodeId });
  $('#inspector-title')?.focus({ preventScroll: true });
});

document.addEventListener('keydown', handleKeyboard);

render();
