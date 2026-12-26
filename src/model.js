// Keyboard modeler: a tree of steps that grows from one Start element.
// Every operation mutates the model and returns a hint string, or null.

export function createModel() {
  return {
    nodes: {
      start: { id: 'start', type: 'start', name: 'Start', parent: null, children: [] },
    },
    selected: 'start',
    nextId: 1,
  };
}

// New diagram: back to a single Start element.
export function reset(model) {
  Object.assign(model, createModel());
  return null;
}

function newId(model) {
  while (model.nodes[`n${model.nextId}`]) model.nextId++;
  return `n${model.nextId++}`;
}

function addNode(model, parentId, index) {
  const id = newId(model);
  model.nodes[id] = { id, type: 'action', name: '', parent: parentId, children: [] };
  model.nodes[parentId].children.splice(index, 0, id);
  model.selected = id;
  return id;
}

// Down: go to the next step. Create it when there is none.
export function moveDown(model) {
  const node = model.nodes[model.selected];
  if (node.type === 'end') return 'An end has no next step.';
  if (node.children.length > 0) {
    model.selected = node.children[0];
  } else {
    addNode(model, node.id, 0);
  }
  return null;
}

// Up: go back to the previous step.
export function moveUp(model) {
  const node = model.nodes[model.selected];
  if (node.parent) model.selected = node.parent;
  return null;
}

// Left (-1) / Right (+1): go to the neighbor option. Create it when there is none.
// A new option makes the parent a decision.
export function moveSide(model, direction) {
  const node = model.nodes[model.selected];
  if (!node.parent) return 'The Start element has no options.';
  const parent = model.nodes[node.parent];
  const target = parent.children.indexOf(node.id) + direction;
  if (target >= 0 && target < parent.children.length) {
    model.selected = parent.children[target];
    return null;
  }
  if (parent.type === 'start') return 'Start has one next step. Add options after a decision.';
  addNode(model, parent.id, direction < 0 ? 0 : parent.children.length);
  parent.type = 'decision';
  return null;
}

// T: cycle action -> decision -> end -> action.
// A type that does not fit the next steps is skipped:
// an action has at most one next step, an end has none.
const TYPE_CYCLE = ['action', 'decision', 'end'];
const fits = {
  action: (n) => n.children.length <= 1,
  decision: () => true,
  end: (n) => n.children.length === 0,
};
export function toggleType(model) {
  const node = model.nodes[model.selected];
  if (node.type === 'start') return 'The Start element has a fixed type.';
  const at = TYPE_CYCLE.indexOf(node.type);
  for (let step = 1; step < TYPE_CYCLE.length; step++) {
    const type = TYPE_CYCLE[(at + step) % TYPE_CYCLE.length];
    if (fits[type](node)) {
      node.type = type;
      return null;
    }
  }
  return 'A decision with options stays a decision. Remove options first.';
}

// Delete: remove the selected element. Its next steps move up to its place.
export function remove(model) {
  const node = model.nodes[model.selected];
  if (node.type === 'start') return 'The Start element cannot be deleted.';
  const parent = model.nodes[node.parent];
  if (parent.type === 'start' && node.children.length > 1) {
    return 'Start has one next step. Remove the options first.';
  }
  const siblings = parent.children;
  const index = siblings.indexOf(node.id);
  siblings.splice(index, 1, ...node.children);
  node.children.forEach((child) => { model.nodes[child].parent = parent.id; });
  if (siblings.length > 1 && parent.type === 'action') parent.type = 'decision';
  delete model.nodes[node.id];
  model.selected = siblings[index] ?? siblings[index - 1] ?? parent.id;
  return null;
}

// Insert: add a new action between the selected element and its next step.
// The caption stays on the line that comes from the selected element.
export function insert(model) {
  const node = model.nodes[model.selected];
  if (node.type === 'end') return 'An end has no next step.';
  if (node.children.length > 1) return 'Insert needs one next step. Select an option and insert below it.';
  const id = newId(model);
  const inserted = { id, type: 'action', name: '', parent: node.id, children: [...node.children] };
  const next = model.nodes[node.children[0]];
  if (next) {
    next.parent = id;
    if (next.caption) {
      inserted.caption = next.caption;
      delete next.caption;
    }
  }
  model.nodes[id] = inserted;
  node.children = [id];
  model.selected = id;
  return null;
}

// ---- Cut, copy, paste ----
// A clip is a copy of the selected element and all elements below it.

function subtreeIds(model, id) {
  return [id, ...model.nodes[id].children.flatMap((child) => subtreeIds(model, child))];
}

export function copySubtree(model) {
  const ids = subtreeIds(model, model.selected);
  return { root: model.selected, nodes: structuredClone(ids.map((id) => model.nodes[id])) };
}

// Remove the selected element and all elements below it.
export function cutSubtree(model) {
  const node = model.nodes[model.selected];
  if (node.type === 'start') return 'The Start element cannot be cut. Use copy.';
  subtreeIds(model, node.id).forEach((id) => delete model.nodes[id]);
  const siblings = model.nodes[node.parent].children;
  const index = siblings.indexOf(node.id);
  siblings.splice(index, 1);
  model.selected = siblings[index] ?? siblings[index - 1] ?? node.parent;
  return null;
}

// Paste the clip below the selected element, with new ids.
// When the element has a next step already, the clip becomes one more option.
export function paste(model, clip) {
  if (!clip) return 'Nothing to paste. Cut or copy an element first.';
  const target = model.nodes[model.selected];
  if (target.type === 'end') return 'An end has no next step.';
  if (target.type === 'start' && target.children.length > 0) return 'Start has one next step. Add options after a decision.';
  const ids = new Map(clip.nodes.map((n) => [n.id, newId(model)]));
  for (const original of clip.nodes) {
    const node = structuredClone(original);
    node.id = ids.get(original.id);
    node.children = node.children.map((child) => ids.get(child));
    if (original.id === clip.root) {
      node.parent = target.id;
      if (node.type === 'start') node.type = 'action';
    } else {
      node.parent = ids.get(node.parent);
    }
    model.nodes[node.id] = node;
  }
  target.children.push(ids.get(clip.root));
  if (target.children.length > 1 && target.type === 'action') target.type = 'decision';
  model.selected = ids.get(clip.root);
  return null;
}

// An element whose name starts with "#" links to that heading in the same note.
export function isLink(node) {
  return node.name.startsWith('#') && node.name.length > 1;
}

// The shown name. An empty name falls back to the type.
const DEFAULT_NAMES = { start: 'Start', action: 'Action', decision: 'Decision', end: 'End' };
export function displayName(node) {
  return node.name || DEFAULT_NAMES[node.type];
}

// The caption of the line that leads into an element.
export function setCaption(model, id, caption) {
  model.nodes[id].caption = caption.trim();
}

export function rename(model, name) {
  model.nodes[model.selected].name = name.trim();
}

// Tree layout: leaves get one column each, a parent is left aligned over its first child.
export function layout(model) {
  const positions = {};
  let column = 0;
  function place(id, depth) {
    const node = model.nodes[id];
    if (node.children.length === 0) {
      positions[id] = { x: column++, y: depth };
    } else {
      node.children.forEach((child) => place(child, depth + 1));
      positions[id] = { x: positions[node.children[0]].x, y: depth };
    }
  }
  place('start', 0);
  return { positions, columns: column };
}

// Mermaid flowchart code for the current tree.
export function toMermaid(model) {
  const label = (n) => displayName(n).replace(/"/g, '#quot;');
  const shape = (n) => {
    if (n.type === 'start') return `${n.id}(("${label(n)}"))`;
    if (n.type === 'decision') return `${n.id}{"${label(n)}"}`;
    if (n.type === 'end') return `${n.id}((("${label(n)}")))`;
    return `${n.id}["${label(n)}"]`;
  };
  const lines = ['flowchart TD'];
  const edges = [];
  (function walk(id) {
    const node = model.nodes[id];
    lines.push(`  ${shape(node)}`);
    node.children.forEach((child) => {
      const caption = model.nodes[child].caption;
      const arrow = caption ? `-->|"${caption.replace(/"/g, '#quot;')}"|` : '-->';
      edges.push(`  ${id} ${arrow} ${child}`);
      walk(child);
    });
  })('start');
  // Convention: a name that starts with "#" links to that heading in the same note.
  // Obsidian opens the shown text as a link for elements with the internal-link class.
  const links = Object.values(model.nodes).filter(isLink).map((n) => n.id);
  const classes = links.length ? [`  class ${links.join(',')} internal-link;`] : [];
  return [...lines, ...edges, ...classes].join('\n');
}

// Mermaid code as a Markdown code block, as Obsidian shows it.
export function toObsidian(model) {
  return `\`\`\`mermaid\n${toMermaid(model)}\n\`\`\``;
}

// ---- Markdown note ----
// One file: the Mermaid code block, then one heading per link element ("#" name),
// in flow order, with the element's details below it.

// The heading text. A link name "#Check input" gives the heading "Check input",
// so the link finds its heading.
export function headingText(node) {
  return isLink(node) ? node.name.slice(1) : displayName(node);
}

export function setDetails(model, id, details) {
  const text = details.trimEnd();
  if (text) model.nodes[id].details = text;
  else delete model.nodes[id].details;
}

// The elements in flow order: depth first, options from left to right.
export function flowOrder(model) {
  const order = [];
  (function walk(id) {
    order.push(model.nodes[id]);
    model.nodes[id].children.forEach(walk);
  })('start');
  return order;
}

// The elements that get a heading: the link elements, in flow order.
export function headingNodes(model) {
  return flowOrder(model).filter(isLink);
}

export function toMarkdown(model) {
  const sections = headingNodes(model)
    .map((node) => (node.details ? `## ${headingText(node)}\n\n${node.details}` : `## ${headingText(node)}`));
  return [toObsidian(model), ...sections].join('\n\n');
}

// ---- Mermaid import ----
// Reads the flowchart subset that toMermaid writes: one Start, a tree of steps.

const NODE_TEXT = /^([A-Za-z0-9_]+)\s*(?:\(\(\((.*)\)\)\)|\(\((.*)\)\)|\{(.*)\}|\[(.*)\])?$/;
const ARROW = /\s*-->\s*(?:\|([^|]*)\|\s*)?/;

function unquote(text) {
  const t = text.trim();
  const inner = /^".*"$/.test(t) ? t.slice(1, -1) : t;
  return inner.replace(/#quot;/g, '"');
}

function readNode(text, defs, lineNo) {
  const m = NODE_TEXT.exec(text.trim());
  if (!m) throw new Error(`Line ${lineNo}: cannot read "${text.trim()}".`);
  const [, id, end, round, decision, box] = m;
  let shape = null;
  if (end !== undefined) shape = { type: 'end', label: unquote(end) };
  else if (round !== undefined) shape = { type: 'action', label: unquote(round) };
  else if (decision !== undefined) shape = { type: 'decision', label: unquote(decision) };
  else if (box !== undefined) shape = { type: 'action', label: unquote(box) };
  if (!defs.has(id) || shape) defs.set(id, shape ?? defs.get(id) ?? null);
  return id;
}

// Parse Mermaid text into a new node map. Throws an Error with a readable message.
export function parseMermaid(text) {
  const lines = text.split('\n');
  const header = lines.findIndex((l) => l.trim() && !l.trim().startsWith('%%'));
  if (header < 0 || !/^(flowchart|graph)\b/.test(lines[header].trim())) {
    throw new Error('The first line must be "flowchart TD".');
  }
  const defs = new Map();
  const edges = [];
  lines.forEach((raw, i) => {
    const line = raw.trim();
    if (i <= header || !line || line.startsWith('%%')) return;
    // Class lines come from the "#" naming convention, so the import does not need them.
    if (/^class\s+[\w,]+\s+[\w-]+;?$/.test(line)) return;
    const parts = line.split(ARROW);
    let from = readNode(parts[0], defs, i + 1);
    for (let p = 1; p < parts.length; p += 2) {
      const to = readNode(parts[p + 1] ?? '', defs, i + 1);
      edges.push({ from, to, caption: parts[p] === undefined ? '' : unquote(parts[p]) });
      from = to;
    }
  });
  if (defs.size === 0) throw new Error('The diagram is empty.');

  const parentOf = new Map();
  for (const { from, to } of edges) {
    if (parentOf.has(to)) throw new Error(`"${to}" has more than one incoming line. Only trees are supported.`);
    parentOf.set(to, from);
  }
  const roots = [...defs.keys()].filter((id) => !parentOf.has(id));
  if (roots.length !== 1) throw new Error(`The diagram needs exactly one first element. Found ${roots.length}.`);
  const [root] = roots;
  if (root !== 'start' && defs.has('start')) throw new Error('Only the first element can have the id "start".');

  const rename = (id) => (id === root ? 'start' : id);
  const nodes = {};
  for (const [id, shape] of defs) {
    const nid = rename(id);
    const type = id === root ? 'start' : (shape?.type ?? 'action');
    const label = shape ? shape.label : id;
    const node = { id: nid, type, name: label === DEFAULT_NAMES[type] && type !== 'start' ? '' : label, parent: null, children: [] };
    nodes[nid] = node;
  }
  for (const { from, to, caption } of edges) {
    const child = nodes[rename(to)];
    child.parent = rename(from);
    if (caption) child.caption = caption;
    nodes[rename(from)].children.push(child.id);
  }

  const seen = new Set();
  (function walk(id) { seen.add(id); nodes[id].children.forEach(walk); })('start');
  if (seen.size !== defs.size) throw new Error('The diagram has a loop. Only trees are supported.');

  for (const node of Object.values(nodes)) {
    if (node.type === 'end' && node.children.length) throw new Error(`The end "${node.id}" cannot have a next step.`);
    if (node.type === 'start' && node.children.length > 1) throw new Error('Start can have only one next step.');
    if (node.type === 'action' && node.children.length > 1) node.type = 'decision';
  }
  return nodes;
}

// Replace the diagram with the parsed Mermaid text. Returns an error message, or null.
// The model does not change when the text has an error.
export function applyMermaid(model, text) {
  let nodes;
  try {
    nodes = parseMermaid(text);
  } catch (error) {
    return error.message;
  }
  const numbers = Object.keys(nodes).map((id) => /^n(\d+)$/.exec(id)?.[1]).filter(Boolean).map(Number);
  // Details are not part of the Mermaid code. Keep them for elements whose id stays.
  for (const node of Object.values(nodes)) {
    const details = model.nodes[node.id]?.details;
    if (details) node.details = details;
  }
  model.nodes = nodes;
  model.nextId = Math.max(0, ...numbers) + 1;
  if (!nodes[model.selected]) model.selected = 'start';
  return null;
}
