import {
  buildMarkdown,
  createConnection,
  createNode,
  createProject,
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
let connectFromId;
let importNeedsReview = false;
let importAnalysis;
let suppressedClickUntil = 0;
let saveTimer;

try {
  project = loadProject();
} catch (error) {
  project = createProject();
  setStatus(`Saved project could not be loaded: ${error.message}`);
}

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

  for (const connection of project.connections) {
    const source = getNode(connection.from);
    const target = getNode(connection.to);
    if (!source || !target) continue;

    const startX = source.position.x + 214;
    const startY = source.position.y + 53;
    const endX = target.position.x;
    const endY = target.position.y + 53;
    let pathData;
    const isLoop = endX <= source.position.x;

    if (isLoop) {
      const arcY = Math.max(24, Math.min(startY, endY) - 70);
      pathData = `M ${startX} ${startY} C ${startX + 55} ${arcY}, ${endX - 55} ${arcY}, ${endX} ${endY}`;
    } else {
      const bend = Math.max(45, (endX - startX) / 2);
      pathData = `M ${startX} ${startY} C ${startX + bend} ${startY}, ${endX - bend} ${endY}, ${endX} ${endY}`;
    }

    const path = document.createElementNS(svgNamespace, 'path');
    path.setAttribute('d', pathData);
    path.setAttribute('class', `edge-path${isLoop ? ' is-loop' : ''}`);
    path.setAttribute('marker-end', 'url(#arrowhead)');
    connectionsSvg.append(path);

    if (connection.label.trim()) {
      const label = document.createElementNS(svgNamespace, 'text');
      label.setAttribute('class', 'edge-label');
      label.setAttribute('x', String((startX + endX) / 2));
      label.setAttribute('y', String((startY + endY) / 2 - 7));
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
  const maxX = Math.max(700, ...project.nodes.map((node) => node.position.x + 250));
  const maxY = Math.max(470, ...project.nodes.map((node) => node.position.y + 145));
  canvas.style.width = `${maxX}px`;
  canvas.style.height = `${maxY}px`;
  renderConnections(maxX, maxY);
  nodesLayer.replaceChildren();
  for (const node of project.nodes) {
    const card = htmlElement('button', 'node-card');
    card.type = 'button';
    card.dataset.nodeId = node.id;
    card.dataset.type = node.type;
    card.style.left = `${node.position.x}px`;
    card.style.top = `${node.position.y}px`;
    card.classList.toggle('is-selected', node.id === selectedNodeId);
    card.classList.toggle('is-connecting', node.id === connectFromId);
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

  $('#node-count').textContent = `${project.nodes.length} ${project.nodes.length === 1 ? 'step' : 'steps'}`;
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

    const outcomes = htmlElement('div', 'outcomes');
    outcomes.append(
      htmlElement('p', 'outcomes-heading', 'Outcomes'),
      htmlElement('span', 'field-hint', 'Each branch needs a distinct label. Connect a new path with the Connect control.'),
    );
    for (const connection of project.connections.filter((edge) => edge.from === node.id)) {
      const row = htmlElement('label', 'outcome-row');
      row.append(
        textInput('Outcome label', 'outcome', connection.label, {
          placeholder: 'e.g. ready',
          'data-connection-id': connection.id,
          'aria-label': `Outcome label for connection to ${getNode(connection.to)?.label ?? connection.to}`,
        }),
        htmlElement('span', 'outcome-arrow', '→'),
      );
      outcomes.append(row);
    }
    fields.append(outcomes);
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

  const connected = project.connections.filter((edge) => edge.from === node.id || edge.to === node.id);
  if (connected.length) {
    const list = htmlElement('ul', 'connected-list');
    for (const edge of connected) {
      const isOutgoing = edge.from === node.id;
      const source = getNode(edge.from);
      const other = getNode(isOutgoing ? edge.to : edge.from);
      const row = htmlElement('li');
      row.append(
        htmlElement('span', '', isOutgoing ? (edge.label || 'Next') : 'From'),
        htmlElement('strong', '', other?.label ?? 'Missing step'),
      );
      const removeConnection = htmlElement('button', 'connection-remove', 'Remove');
      removeConnection.type = 'button';
      removeConnection.dataset.deleteConnection = edge.id;
      removeConnection.setAttribute(
        'aria-label',
        `Remove connection from ${source?.label ?? edge.from} to ${getNode(edge.to)?.label ?? edge.to}`,
      );
      row.append(removeConnection);
      list.append(row);
    }
    fields.append(list);
  }

  inspector.append(fields);
  const footer = htmlElement('div', 'inspector-footer');
  footer.append(selectField(node.type, true));
  const deleteButton = htmlElement('button', 'button delete-button', 'Delete step');
  deleteButton.type = 'button';
  deleteButton.dataset.deleteNode = node.id;
  footer.append(deleteButton);
  inspector.append(footer);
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
  for (const type of ['start', 'action', 'decision', 'end']) {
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
  $('#validation-count').textContent = `${issues.length} ${issues.length === 1 ? 'issue' : 'issues'}`;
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
  const rightmost = Math.max(70, ...project.nodes.map((node) => node.position.x));
  const count = project.nodes.filter((node) => node.type === type).length + 1;
  const node = createNode(
    type,
    `${type[0].toUpperCase()}${type.slice(1)} ${count}`,
    { x: rightmost + 290, y: 80 + (count % 3) * 165 },
  );
  project.nodes.push(node);
  selectedNodeId = node.id;
  connectFromId = undefined;
  persistProject();
  render({ focusNodeId: node.id });
  $('#inspector-title')?.focus({ preventScroll: true });
}

function deleteNode(nodeId) {
  project.nodes = project.nodes.filter((node) => node.id !== nodeId);
  project.connections = project.connections.filter(
    (connection) => connection.from !== nodeId && connection.to !== nodeId,
  );
  if (selectedNodeId === nodeId) selectedNodeId = undefined;
  if (connectFromId === nodeId) connectFromId = undefined;
  persistProject();
  render();
}

function startConnectMode() {
  if (!getNode(selectedNodeId)) {
    setStatus('Select a starting step before connecting.');
    return;
  }
  connectFromId = selectedNodeId;
  render();
  setStatus('Choose a target step on the canvas.');
}

function connectTo(nodeId) {
  if (!connectFromId) return;
  const sourceId = connectFromId;
  project.connections.push(createConnection(sourceId, nodeId));
  connectFromId = undefined;
  selectedNodeId = sourceId;
  persistProject();
  render({ focusNodeId: nodeId });
  setStatus('Connection added. Edit its outcome label in the decision inspector.');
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
    if (event.key === 'Escape' && connectFromId) {
      event.preventDefault();
      connectFromId = undefined;
      render();
      setStatus('Connection cancelled.');
    }
    return;
  }

  if (event.key === 'Escape' && connectFromId) {
    event.preventDefault();
    connectFromId = undefined;
    render();
    setStatus('Connection cancelled.');
    return;
  }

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
  } else if (event.key.toLowerCase() === 'c') {
    event.preventDefault();
    connectFromId ? connectTo(getNode(selectedNodeId)?.id) : startConnectMode();
  } else if (event.key.toLowerCase() === 't' && selectedNodeId) {
    event.preventDefault();
    const node = getNode(selectedNodeId);
    const cycle = ['action', 'decision', 'start', 'end'];
    node.type = cycle[(cycle.indexOf(node.type) + 1) % cycle.length];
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
  if (!field || !node) return;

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
$('#connect-mode').addEventListener('click', startConnectMode);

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
    selectedNodeId = undefined;
    connectFromId = undefined;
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
    `${importAnalysis.project.nodes.length} nodes and ${importAnalysis.project.connections.length} connections recognized.`,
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
  selectedNodeId = undefined;
  connectFromId = undefined;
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
  if (Date.now() < suppressedClickUntil) return;
  const card = event.target.closest('.node-card');
  if (!card) return;
  const nodeId = card.dataset.nodeId;

  if (connectFromId) {
    connectTo(nodeId);
    return;
  }
  selectedNodeId = nodeId;
  render();
  $('#inspector-title')?.focus({ preventScroll: true });
});

nodesLayer.addEventListener('pointerdown', (event) => {
  const card = event.target.closest('.node-card');
  if (!card || event.button !== 0) return;
  const node = getNode(card.dataset.nodeId);
  if (!node) return;
  const start = {
    clientX: event.clientX,
    clientY: event.clientY,
    x: node.position.x,
    y: node.position.y,
    moved: false,
  };
  card.setPointerCapture(event.pointerId);
  card.classList.add('is-dragging');
  const move = (moveEvent) => {
    const dx = moveEvent.clientX - start.clientX;
    const dy = moveEvent.clientY - start.clientY;
    if (Math.abs(dx) + Math.abs(dy) > 4) start.moved = true;
    if (!start.moved) return;
    node.position = { x: Math.max(20, start.x + dx), y: Math.max(20, start.y + dy) };
    card.style.left = `${node.position.x}px`;
    card.style.top = `${node.position.y}px`;
    const maxX = Math.max(700, ...project.nodes.map((item) => item.position.x + 250));
    const maxY = Math.max(470, ...project.nodes.map((item) => item.position.y + 145));
    canvas.style.width = `${maxX}px`;
    canvas.style.height = `${maxY}px`;
    renderConnections(maxX, maxY);
  };
  const end = () => {
    card.classList.remove('is-dragging');
    card.removeEventListener('pointermove', move);
    card.removeEventListener('pointerup', end);
    card.removeEventListener('pointercancel', end);
    if (start.moved) {
      suppressedClickUntil = Date.now() + 180;
      persistProject();
      render();
    }
  };
  card.addEventListener('pointermove', move);
  card.addEventListener('pointerup', end, { once: true });
  card.addEventListener('pointercancel', end, { once: true });
});

inspector.addEventListener('input', handleInspectorInput);
inspector.addEventListener('change', (event) => {
  if (event.target.dataset.field !== 'type') return;
  const node = getNode(selectedNodeId);
  if (!node) return;
  updateNodeField(node, 'type', event.target.value);
  persistProject();
  render({ focusNodeId: node.id });
  $('#inspector-title')?.focus({ preventScroll: true });
});

inspector.addEventListener('click', (event) => {
  const connectionButton = event.target.closest('[data-delete-connection]');
  if (connectionButton) {
    project.connections = project.connections.filter(
      (connection) => connection.id !== connectionButton.dataset.deleteConnection,
    );
    persistProject();
    render();
    setStatus('Connection removed.');
    return;
  }

  const deleteButton = event.target.closest('[data-delete-node]');
  if (deleteButton) deleteNode(deleteButton.dataset.deleteNode);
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
