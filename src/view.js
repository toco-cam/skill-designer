import {
  applyMermaid, copySubtree, isLink, createModel, cutSubtree, insert, paste, reset, displayName, layout, moveDown, moveSide, moveUp, remove, rename, setCaption, toMermaid, toObsidian, headingNodes, headingText, setDetails, toMarkdown, toggleType,
} from './model.js';
import { createHistory } from './history.js';

const COL = 200;
const ROW = 120;
const PAD = 60;

const model = createModel();
const history = createHistory();
// The last cut or copied part of the diagram. It stays for more pastes.
let clip = null;
// null: model mode. { kind: 'node' }: edit the selected element's name.
// { kind: 'caption', id }: edit the caption of the line into element `id`.
let editing = null;

const canvas = document.getElementById('canvas');
const nodesEl = document.getElementById('nodes');
const edgesEl = document.getElementById('edges');
const hintEl = document.getElementById('hint');
const mermaidEl = document.getElementById('mermaid');
const shortcutsDialog = document.getElementById('shortcuts');
const mermaidErrorEl = document.getElementById('mermaid-error');

function center(pos) {
  return { x: PAD + pos.x * COL + COL / 2, y: PAD + pos.y * ROW + 30 };
}

function makeInput(value, label) {
  const input = document.createElement('input');
  input.value = value;
  input.setAttribute('aria-label', label);
  return input;
}

function renderNode(n, positions) {
  const el = document.createElement('div');
  const c = center(positions[n.id]);
  el.className = `node node-${n.type}${n.id === model.selected ? ' selected' : ''}`;
  el.dataset.id = n.id;
  el.dataset.type = n.type;
  el.style.left = `${c.x}px`;
  el.style.top = `${c.y}px`;
  if (editing?.kind === 'node' && n.id === model.selected) {
    el.append(makeInput(n.name, 'Name'));
  } else {
    const label = document.createElement('span');
    label.textContent = displayName(n);
    if (!n.name) label.className = 'placeholder';
    if (isLink(n)) label.className = 'link';
    el.append(label);
  }
  return el;
}

// The caption sits on the last vertical part of the line, above the element.
function renderCaption(n, positions) {
  const isEditing = editing?.kind === 'caption' && editing.id === n.id;
  if (!n.caption && !isEditing) return null;
  const a = center(positions[n.parent]);
  const b = center(positions[n.id]);
  const el = document.createElement('div');
  el.className = 'caption';
  el.dataset.edge = n.id;
  el.style.left = `${b.x}px`;
  el.style.top = `${((a.y + b.y) / 2 + b.y - 24) / 2}px`;
  if (isEditing) el.append(makeInput(n.caption || '', 'Caption'));
  else el.textContent = n.caption;
  return el;
}

function render() {
  const { positions, columns } = layout(model);
  const depth = Math.max(...Object.values(positions).map((p) => p.y)) + 1;
  const width = PAD * 2 + columns * COL;
  const height = PAD * 2 + depth * ROW;
  nodesEl.style.width = `${width}px`;
  nodesEl.style.height = `${height}px`;
  edgesEl.setAttribute('width', width);
  edgesEl.setAttribute('height', height);

  const lines = Object.values(model.nodes).filter((n) => n.parent);
  edgesEl.innerHTML = lines
    .map((n) => {
      const a = center(positions[n.parent]);
      const b = center(positions[n.id]);
      const midY = (a.y + b.y) / 2;
      const d = `M${a.x} ${a.y + 24} V${midY} H${b.x} V${b.y - 24}`;
      // Options share the first part of their lines. Only the last part belongs to one line.
      const own = `M${b.x} ${midY} V${b.y - 24}`;
      return `<path class="line" d="${d}" /><path class="hit" data-edge="${n.id}" d="${own}" />`;
    })
    .join('');

  nodesEl.replaceChildren(
    ...Object.values(model.nodes).map((n) => renderNode(n, positions)),
    ...lines.map((n) => renderCaption(n, positions)).filter(Boolean),
  );

  // Do not overwrite the text while the user types in it.
  if (document.activeElement !== mermaidEl) {
    mermaidEl.value = toMermaid(model);
    mermaidErrorEl.textContent = '';
  }
  renderMarkdown();


  nodesEl.querySelector('.selected').scrollIntoView({ block: 'nearest', inline: 'nearest' });
  const input = nodesEl.querySelector('input');
  if (input) {
    input.focus();
    input.select();
  }
}

// Markdown sidebar: the file as it is copied. First the Mermaid code block,
// then one section per link element, in flow order.
// It is not rebuilt while the user types in it, so the text field keeps the focus.
const mdSectionsEl = document.getElementById('md-sections');
function renderMarkdown() {
  if (mdSectionsEl.contains(document.activeElement)) return;
  const block = document.createElement('pre');
  block.className = 'md-block';
  block.textContent = toObsidian(model);
  const nodes = headingNodes(model);
  const empty = document.createElement('p');
  empty.className = 'md-empty';
  empty.textContent = 'Start an element name with # to add a heading for it here.';
  mdSectionsEl.replaceChildren(
    block,
    ...(nodes.length ? [] : [empty]),
    ...nodes.map((node) => {
      const section = document.createElement('section');
      section.className = `md-section${node.id === model.selected ? ' selected' : ''}`;
      section.dataset.id = node.id;
      const heading = document.createElement('h3');
      heading.textContent = headingText(node);
      heading.title = 'Select this element';
      const details = document.createElement('textarea');
      details.value = node.details || '';
      details.placeholder = 'Details';
      details.setAttribute('aria-label', `Details of ${headingText(node)}`);
      section.append(heading, details);
      return section;
    }),
  );
}

// A click on a heading selects its element.
mdSectionsEl.addEventListener('click', (event) => {
  const heading = event.target.closest('h3');
  if (!heading) return;
  model.selected = heading.parentElement.dataset.id;
  render();
});

// Details are saved when the text field loses the focus. Undo can bring them back.
mdSectionsEl.addEventListener('change', (event) => {
  const id = event.target.closest('.md-section')?.dataset.id;
  if (!id || !model.nodes[id]) return;
  history.run(model, () => setDetails(model, id, event.target.value));
  render();
});
mdSectionsEl.addEventListener('focusout', () => {
  // Rebuild after the focus left the sidebar, so it shows the current diagram.
  setTimeout(() => { if (!mdSectionsEl.contains(document.activeElement)) renderMarkdown(); });
});

function showHint(text) {
  hintEl.textContent = text || '';
}

function saveEdit() {
  const input = nodesEl.querySelector('input');
  const { kind, id } = editing;
  if (input && kind === 'node') history.run(model, () => rename(model, input.value));
  if (input && kind === 'caption') history.run(model, () => setCaption(model, id, input.value));
}

function leaveEdit() {
  saveEdit();
  editing = null;
  render();
}

// Tab: switch between the name of the element and the caption of the line into it.
function switchEdit() {
  if (editing?.kind === 'caption') {
    saveEdit();
    model.selected = editing.id;
    editing = { kind: 'node' };
  } else if (model.selected === 'start') {
    return 'The Start element has no line into it.';
  } else {
    if (editing) saveEdit();
    editing = { kind: 'caption', id: model.selected };
  }
  render();
  return null;
}

document.addEventListener('keydown', (event) => {
  if (shortcutsDialog.open) return;
  // Text areas in the sidebars use the keys as normal text keys.
  if (event.target.tagName === 'TEXTAREA') return;
  if (event.key === 'Tab' && !event.metaKey && !event.ctrlKey && !event.altKey) {
    event.preventDefault();
    showHint(switchEdit());
    return;
  }
  if (editing) {
    if (event.key === 'Escape' || event.key === 'Enter') {
      event.preventDefault();
      leaveEdit();
    }
    return;
  }
  if ((event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey) {
    const commands = {
      z: () => history.undo(model),
      c: () => { clip = copySubtree(model); return 'Copied. Select an element and press ⌘V to paste below it.'; },
      x: () => {
        if (model.selected === 'start') return 'The Start element cannot be cut. Use copy.';
        clip = copySubtree(model);
        return history.run(model, () => cutSubtree(model));
      },
      v: () => history.run(model, () => paste(model, clip)),
      i: () => history.run(model, () => insert(model)),
    };
    const command = commands[event.key.toLowerCase()];
    if (command) {
      event.preventDefault();
      showHint(command());
      render();
      return;
    }
  }
  if (event.metaKey || event.ctrlKey || event.altKey) return;

  const actions = {
    ArrowDown: () => moveDown(model),
    ArrowUp: () => moveUp(model),
    ArrowLeft: () => moveSide(model, -1),
    ArrowRight: () => moveSide(model, 1),
    t: () => toggleType(model),
    T: () => toggleType(model),
    Delete: () => remove(model),
    Backspace: () => remove(model),
  };
  let hint = null;
  if (event.key === 'Enter') editing = { kind: 'node' };
  else if (actions[event.key]) hint = history.run(model, actions[event.key]);
  else return;
  event.preventDefault();
  showHint(hint);
  render();
});

// Typing in the Mermaid text updates the diagram when the text is valid.
let typingTimer;
mermaidEl.addEventListener('input', () => {
  clearTimeout(typingTimer);
  typingTimer = setTimeout(() => {
    mermaidErrorEl.textContent = history.run(model, () => applyMermaid(model, mermaidEl.value)) || '';
    render();
  }, 300);
});

// On leave, show the clean code again. Text with an error stays, so it can be fixed.
mermaidEl.addEventListener('blur', () => {
  clearTimeout(typingTimer);
  const error = history.run(model, () => applyMermaid(model, mermaidEl.value));
  if (error) mermaidErrorEl.textContent = error;
  else render();
});

// New diagram. Undo brings the old one back. The button gives the focus
// back to the page, so Enter does not press the button again.
const resetButton = document.getElementById('reset');
resetButton.addEventListener('click', () => {
  editing = null;
  showHint(history.run(model, () => reset(model)) ?? 'New diagram. Press ⌘Z to get the old one back.');
  resetButton.blur();
  render();
});

// Open or close a sidebar. All sidebars are closed at the start.
function setupSidebar(panelId, bodyId, buttonId, label) {
  const panel = document.getElementById(panelId);
  const body = document.getElementById(bodyId);
  const button = document.getElementById(buttonId);
  button.addEventListener('click', () => {
    const open = body.hidden;
    body.hidden = !open;
    panel.classList.toggle('collapsed', !open);
    button.setAttribute('aria-expanded', String(open));
    button.setAttribute('aria-label', `${open ? 'Hide' : 'Show'} ${label}`);
    button.blur();
  });
}
setupSidebar('code-panel', 'code-body', 'toggle-code', 'Mermaid code');
setupSidebar('md-panel', 'md-body', 'toggle-md', 'Mermaid + Markdown note');

// Copy text to the clipboard. The clipboard API can be blocked, for example
// on a file:// page. Then a hidden text area and the copy command do the work.
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    const copied = document.execCommand('copy');
    area.remove();
    return copied;
  }
}

// Copy the Markdown note: one heading per element with its details.
const copyMdButton = document.getElementById('copy-md');
let copyMdTimer;
copyMdButton.addEventListener('click', async () => {
  copyMdButton.blur();
  copyMdButton.textContent = (await copyText(toMarkdown(model))) ? 'Copied' : 'Copy failed';
  clearTimeout(copyMdTimer);
  copyMdTimer = setTimeout(() => { copyMdButton.textContent = 'Copy for Obsidian'; }, 1500);
});

// Copy the diagram as a Mermaid code block for Obsidian.
const copyButton = document.getElementById('copy-obsidian');
let copyTimer;
copyButton.addEventListener('click', async () => {
  copyButton.blur();
  copyButton.textContent = (await copyText(toObsidian(model))) ? 'Copied' : 'Copy failed';
  clearTimeout(copyTimer);
  copyTimer = setTimeout(() => { copyButton.textContent = 'Copy for Obsidian'; }, 1500);
});

// Shortcuts dialog. Esc, the Close button or a click outside closes it.
document.getElementById('open-shortcuts').addEventListener('click', (event) => {
  event.currentTarget.blur();
  shortcutsDialog.showModal();
});
document.getElementById('close-shortcuts').addEventListener('click', () => shortcutsDialog.close());
shortcutsDialog.addEventListener('click', (event) => {
  if (event.target === shortcutsDialog) shortcutsDialog.close();
});
// After closing, the keys work on the diagram again.
shortcutsDialog.addEventListener('close', () => document.activeElement?.blur());

// A click on a line or on its caption edits the caption.
canvas.addEventListener('mousedown', (event) => {
  if (event.target.closest('input')) return;
  const edgeId = event.target.closest('[data-edge]')?.dataset.edge;
  if (editing) leaveEdit();
  if (edgeId) {
    event.preventDefault();
    editing = { kind: 'caption', id: edgeId };
    showHint(null);
    render();
  }
});

render();
