export const PROJECT_VERSION = 1;
export const NODE_TYPES = ['start', 'action', 'decision', 'end'];

const STORAGE_KEY = 'skill-designer.active-project.v1';

const defaultDetails = () => ({
  instructions: '',
  prompt: '',
  loopLimit: '',
});

export function createId(prefix = 'node') {
  return `${prefix}-${globalThis.crypto.randomUUID()}`;
}

export function createNode(type, label, position = { x: 80, y: 80 }, id = createId()) {
  return {
    id,
    type,
    label,
    details: defaultDetails(),
    position: { x: position.x, y: position.y },
  };
}

export function createConnection(from, to, label = '', id = createId('connection')) {
  return { id, from, to, label };
}

export function createProject() {
  return {
    version: PROJECT_VERSION,
    name: 'Untitled skill',
    nodes: [createNode('start', 'Start', { x: 70, y: 65 }, 'start')],
    connections: [],
  };
}

export const START_COLOR_CLASS = 'startEl';
export const END_COLOR_CLASS = 'endEl';

function nextLabel(project, type) {
  const base = `${type[0].toUpperCase()}${type.slice(1)}`;
  const labels = new Set(project.nodes.map((node) => node.label));
  let count = project.nodes.filter((node) => node.type === type).length + 1;
  while (labels.has(`${base} ${count}`)) count += 1;
  return `${base} ${count}`;
}

function nextOutcomeLabel(project, decisionId) {
  const labels = new Set(project.connections
    .filter((connection) => connection.from === decisionId)
    .map((connection) => connection.label.trim().toLocaleLowerCase()));
  let count = labels.size + 1;
  while (labels.has(`outcome ${count}`)) count += 1;
  return `Outcome ${count}`;
}

// Adds an Action or Decision after the anchor Element and connects it.
// After a Start or an Action, the new Element goes between the anchor and its successor.
// After a Decision, the new Element is the target of a new Decision outcome.
export function insertElementAfter(project, anchorId, type) {
  if (type !== 'action' && type !== 'decision') {
    throw new Error('Only an Action or a Decision can be added.');
  }
  const anchor = project.nodes.find((node) => node.id === anchorId)
    ?? project.nodes.find((node) => node.type === 'start');
  if (!anchor) throw new Error('The Flow has no Start.');
  if (anchor.type === 'end') throw new Error('An End cannot have a next Element.');

  const node = createNode(type, nextLabel(project, type));
  project.nodes.push(node);
  if (anchor.type === 'decision') {
    project.connections.push(createConnection(anchor.id, node.id, nextOutcomeLabel(project, anchor.id)));
    return node;
  }

  const successor = project.connections.find((connection) => connection.from === anchor.id);
  if (successor) successor.from = node.id;
  project.connections.push(createConnection(anchor.id, node.id));
  return node;
}

export function normalizeProject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('The project file must contain a JSON object.');
  }
  if (value.version !== PROJECT_VERSION) {
    throw new Error(`Unsupported project version: ${String(value.version)}.`);
  }
  if (!Array.isArray(value.nodes) || !Array.isArray(value.connections)) {
    throw new Error('The project must contain Element and path arrays.');
  }

  const nodes = value.nodes.map((node) => {
    if (
      !node
      || typeof node.id !== 'string'
      || !/^[A-Za-z0-9_-]+$/.test(node.id)
      || !NODE_TYPES.includes(node.type)
      || typeof node.label !== 'string'
    ) {
      throw new Error('A project node is missing a valid ID, type, or label.');
    }

    return {
      id: node.id,
      type: node.type,
      label: node.label,
      details: {
        instructions: typeof node.details?.instructions === 'string' ? node.details.instructions : '',
        prompt: typeof node.details?.prompt === 'string' ? node.details.prompt : '',
        loopLimit: node.details?.loopLimit === '' || node.details?.loopLimit === undefined
          ? ''
          : String(node.details.loopLimit),
      },
      position: {
        x: Number.isFinite(node.position?.x) ? node.position.x : 80,
        y: Number.isFinite(node.position?.y) ? node.position.y : 80,
      },
    };
  });

  const connections = value.connections.map((connection) => {
    if (
      !connection
      || typeof connection.id !== 'string'
      || !/^[A-Za-z0-9_-]+$/.test(connection.id)
      || typeof connection.from !== 'string'
      || typeof connection.to !== 'string'
    ) {
      throw new Error('A project path is missing a valid ID or endpoint.');
    }

    return {
      id: connection.id,
      from: connection.from,
      to: connection.to,
      label: typeof connection.label === 'string' ? connection.label : '',
    };
  });

  return {
    version: PROJECT_VERSION,
    name: typeof value.name === 'string' ? value.name : 'Untitled skill',
    nodes,
    connections,
  };
}

function createAdjacency(nodes, connections) {
  const outgoing = new Map(nodes.map((node) => [node.id, []]));
  const incoming = new Map(nodes.map((node) => [node.id, []]));

  for (const connection of connections) {
    outgoing.get(connection.from)?.push(connection);
    incoming.get(connection.to)?.push(connection);
  }

  return { outgoing, incoming };
}

function reachableFrom(startIds, adjacency, endpoint) {
  const visited = new Set();
  const pending = [...startIds];

  while (pending.length) {
    const nodeId = pending.pop();
    if (visited.has(nodeId)) continue;
    visited.add(nodeId);
    for (const connection of adjacency.get(nodeId) ?? []) {
      pending.push(connection[endpoint]);
    }
  }

  return visited;
}

function cyclicComponents(nodes, outgoing) {
  let nextIndex = 0;
  const indexes = new Map();
  const lowLinks = new Map();
  const stack = [];
  const onStack = new Set();
  const components = [];

  function visit(nodeId) {
    indexes.set(nodeId, nextIndex);
    lowLinks.set(nodeId, nextIndex);
    nextIndex += 1;
    stack.push(nodeId);
    onStack.add(nodeId);

    for (const connection of outgoing.get(nodeId) ?? []) {
      const target = connection.to;
      if (!indexes.has(target)) {
        visit(target);
        lowLinks.set(nodeId, Math.min(lowLinks.get(nodeId), lowLinks.get(target)));
      } else if (onStack.has(target)) {
        lowLinks.set(nodeId, Math.min(lowLinks.get(nodeId), indexes.get(target)));
      }
    }

    if (lowLinks.get(nodeId) !== indexes.get(nodeId)) return;

    const component = [];
    let member;
    do {
      member = stack.pop();
      onStack.delete(member);
      component.push(member);
    } while (member !== nodeId);

    const hasSelfLoop = component.length === 1
      && (outgoing.get(nodeId) ?? []).some((connection) => connection.to === nodeId);
    if (component.length > 1 || hasSelfLoop) components.push(component);
  }

  for (const node of nodes) {
    if (!indexes.has(node.id)) visit(node.id);
  }

  return components;
}

export function validateProject(project) {
  const issues = [];
  const nodeIds = new Set();
  const connectionIds = new Set();

  for (const node of project.nodes) {
    if (!node.label.trim()) {
      issues.push({
        code: 'empty-label',
        nodeId: node.id,
        message: `The ${node.type} step needs a name.`,
      });
    }
    if (nodeIds.has(node.id)) {
      issues.push({ code: 'duplicate-node-id', nodeId: node.id, message: `Duplicate node ID "${node.id}".` });
    }
    nodeIds.add(node.id);
  }

  for (const connection of project.connections) {
    if (connectionIds.has(connection.id)) {
      issues.push({ code: 'duplicate-connection-id', message: 'A path has a duplicate ID.' });
    }
    connectionIds.add(connection.id);
    if (!nodeIds.has(connection.from) || !nodeIds.has(connection.to)) {
      issues.push({ code: 'missing-endpoint', message: 'A path refers to a missing Element.' });
    }
  }

  const starts = project.nodes.filter((node) => node.type === 'start');
  const ends = project.nodes.filter((node) => node.type === 'end');
  if (starts.length !== 1) {
    issues.push({ code: 'start-count', message: 'A flow must have exactly one Start node.' });
  }
  if (ends.length < 1) {
    issues.push({ code: 'end-count', message: 'A flow must have at least one End node.' });
  }

  const { outgoing, incoming } = createAdjacency(project.nodes, project.connections);
  for (const node of project.nodes) {
    const nodeOutgoing = outgoing.get(node.id) ?? [];
    if (node.type === 'start' && (incoming.get(node.id) ?? []).length) {
      issues.push({
        code: 'start-incoming',
        nodeId: node.id,
        message: 'Start cannot have incoming paths.',
      });
    }
    if ((node.type === 'start' || node.type === 'action') && nodeOutgoing.length !== 1) {
      issues.push({
        code: 'outgoing-count',
        nodeId: node.id,
        message: `${node.type === 'start' ? 'Start' : 'Action'} "${node.label}" must have exactly one successor.`,
      });
    }
    if (node.type === 'start' && nodeOutgoing.some((connection) => {
      const target = project.nodes.find((candidate) => candidate.id === connection.to);
      return target && target.type !== 'action' && target.type !== 'decision';
    })) {
      issues.push({
        code: 'start-target',
        nodeId: node.id,
        message: 'Start must lead to an Action or Decision.',
      });
    }
    if (node.type === 'decision') {
      if (nodeOutgoing.length < 2) {
        issues.push({
          code: 'decision-branches',
          nodeId: node.id,
          message: `Decision "${node.label}" must have at least two outcomes.`,
        });
      }
      const labels = nodeOutgoing.map((connection) => connection.label.trim().toLocaleLowerCase());
      if (labels.some((label) => !label) || new Set(labels).size !== labels.length) {
        issues.push({
          code: 'decision-labels',
          nodeId: node.id,
          message: `Every outcome from "${node.label}" needs a unique, non-empty label.`,
        });
      }
      const loopLimit = node.details?.loopLimit;
      if (loopLimit !== '' && loopLimit !== undefined) {
        const parsedLimit = Number(loopLimit);
        if (!Number.isInteger(parsedLimit) || parsedLimit < 1) {
          issues.push({
            code: 'loop-limit',
            nodeId: node.id,
            message: `The loop limit for "${node.label}" must be a positive whole number.`,
          });
        }
      }
    }
    if (node.type === 'end' && nodeOutgoing.length !== 0) {
      issues.push({
        code: 'end-outgoing',
        nodeId: node.id,
        message: `End "${node.label}" cannot have outgoing paths.`,
      });
    }
  }

  if (starts.length === 1) {
    const reachable = reachableFrom([starts[0].id], outgoing, 'to');
    for (const node of project.nodes) {
      if (!reachable.has(node.id)) {
        issues.push({
          code: 'unreachable',
          nodeId: node.id,
          message: `"${node.label}" is not reachable from Start.`,
        });
      }
    }

    const canReachEnd = reachableFrom(ends.map((node) => node.id), incoming, 'from');
    for (const node of project.nodes) {
      if (!canReachEnd.has(node.id)) {
        issues.push({
          code: 'no-path-to-end',
          nodeId: node.id,
          message: `"${node.label}" cannot reach an End.`,
        });
      }
    }
  }

  const nodeById = new Map(project.nodes.map((node) => [node.id, node]));
  function hasLoopWithoutExit(component) {
    const members = new Set(component);
    const guaranteedExits = new Set(component.filter((nodeId) => nodeById.get(nodeId)?.type === 'decision'
      && (outgoing.get(nodeId) ?? []).some((edge) => nodeById.has(edge.to) && !members.has(edge.to))));
    if (guaranteedExits.size) {
      // These Decisions have an exit from every cycle in this component.
      const remaining = component.filter((nodeId) => !guaranteedExits.has(nodeId));
      const remainingIds = new Set(remaining);
      const restricted = new Map(remaining.map((nodeId) => [
        nodeId,
        (outgoing.get(nodeId) ?? []).filter((edge) => remainingIds.has(edge.to)),
      ]));
      return cyclicComponents(remaining.map((nodeId) => nodeById.get(nodeId)), restricted)
        .some(hasLoopWithoutExit);
    }

    const order = new Map(component.map((nodeId, index) => [nodeId, index]));
    const path = new Set();
    function findLoopWithoutExit(current, start) {
      path.add(current);
      for (const connection of outgoing.get(current) ?? []) {
        const target = connection.to;
        if (target === start) {
          const hasExit = [...path].some((nodeId) => nodeById.get(nodeId)?.type === 'decision'
            && (outgoing.get(nodeId) ?? []).some((edge) => nodeById.has(edge.to) && !path.has(edge.to)));
          if (!hasExit) return true;
        } else if (members.has(target) && order.get(target) >= order.get(start)
          && !path.has(target) && findLoopWithoutExit(target, start)) {
          return true;
        }
      }
      path.delete(current);
      return false;
    }

    return component.some((nodeId) => findLoopWithoutExit(nodeId, nodeId));
  }

  for (const component of cyclicComponents(project.nodes, outgoing)) {
    if (hasLoopWithoutExit(component)) {
      issues.push({
        code: 'loop-exit',
        nodeId: component[0],
        message: 'Every loop needs a Decision with an outcome that exits the repeated path.',
      });
    }
  }

  return issues;
}

export function layoutProject(project) {
  if (!project.nodes.length) return project;
  const { outgoing } = createAdjacency(project.nodes, project.connections);
  const start = project.nodes.find((node) => node.type === 'start') ?? project.nodes[0];
  const state = new Map();
  const lanes = new Map();
  const forward = new Map(project.nodes.map((node) => [node.id, []]));
  const incomingCount = new Map(project.nodes.map((node) => [node.id, 0]));
  let nextLane = 0;

  function moveLane(nodeId, fromLane, toLane, moved = new Set()) {
    if (moved.has(nodeId) || lanes.get(nodeId) !== fromLane) return;
    moved.add(nodeId);
    lanes.set(nodeId, toLane);
    for (const target of forward.get(nodeId)) {
      moveLane(target, fromLane, toLane, moved);
    }
  }

  function visit(nodeId, lane) {
    state.set(nodeId, 'visiting');
    lanes.set(nodeId, lane);
    let firstBranch = true;
    for (const connection of outgoing.get(nodeId) ?? []) {
      if (!forward.has(connection.to) || state.get(connection.to) === 'visiting') continue;
      forward.get(nodeId).push(connection.to);
      incomingCount.set(connection.to, incomingCount.get(connection.to) + 1);
      if (!state.has(connection.to)) {
        if (!firstBranch) nextLane += 1;
        visit(connection.to, firstBranch ? lane : nextLane);
      } else if (state.get(connection.to) === 'visited' && lanes.get(connection.to) === lane) {
        nextLane += 1;
        moveLane(connection.to, lane, nextLane);
      }
      firstBranch = false;
    }
    state.set(nodeId, 'visited');
  }

  visit(start.id, nextLane);
  for (const node of project.nodes) {
    if (!state.has(node.id)) {
      nextLane += 1;
      visit(node.id, nextLane);
    }
  }

  const depth = new Map(project.nodes.map((node) => [node.id, 0]));
  const pending = project.nodes.filter((node) => incomingCount.get(node.id) === 0)
    .map((node) => node.id);
  while (pending.length) {
    const nodeId = pending.shift();
    for (const target of forward.get(nodeId)) {
      depth.set(target, Math.max(depth.get(target), depth.get(nodeId) + 1));
      incomingCount.set(target, incomingCount.get(target) - 1);
      if (incomingCount.get(target) === 0) pending.push(target);
    }
  }

  for (const node of project.nodes) {
    node.position = { x: 70 + lanes.get(node.id) * 300, y: 65 + depth.get(node.id) * 175 };
  }

  return project;
}

export function toMermaid(project) {
  const lines = ['flowchart TD'];
  for (const node of project.nodes) {
    const label = encodeMermaidLabel(node.label);
    if (node.type === 'decision') {
      lines.push(`  ${node.id}{"${label}"}`);
    } else if (node.type === 'action') {
      lines.push(`  ${node.id}["${label}"]`);
    } else {
      lines.push(`  ${node.id}(["${label}"])`);
    }
  }
  for (const connection of project.connections) {
    const label = connection.label.trim()
      ? `|${encodeMermaidLabel(connection.label)}|`
      : '';
    lines.push(`  ${connection.from} -->${label} ${connection.to}`);
  }
  const starts = project.nodes.filter((node) => node.type === 'start').map((node) => node.id);
  const ends = project.nodes.filter((node) => node.type === 'end').map((node) => node.id);
  lines.push(`  classDef ${START_COLOR_CLASS} fill:#d1fadf,stroke:#039855`);
  lines.push(`  classDef ${END_COLOR_CLASS} fill:#e4e7ec,stroke:#475467`);
  if (starts.length) lines.push(`  class ${starts.join(',')} ${START_COLOR_CLASS}`);
  if (ends.length) lines.push(`  class ${ends.join(',')} ${END_COLOR_CLASS}`);
  return lines.join('\n');
}

function encodeMermaidLabel(value) {
  const entities = { '#': '#35;', '&': '#amp;', '"': '#quot;', '|': '#124;', '\n': ' ' };
  return value.replace(/[#&"|\n]/g, (character) => entities[character]);
}

function parseNodeToken(token) {
  const value = token.trim();
  const patterns = [
    [/^([A-Za-z0-9_-]+)\(\[(.+)\]\)$/, 'stadium'],
    [/^([A-Za-z0-9_-]+)\(\((.+)\)\)$/, 'circle'],
    [/^([A-Za-z0-9_-]+)\[(.+)\]$/, 'rectangle'],
    [/^([A-Za-z0-9_-]+)\{(.+)\}$/, 'decision'],
    [/^([A-Za-z0-9_-]+)\((.+)\)$/, 'rounded'],
    [/^([A-Za-z0-9_-]+)$/, 'plain'],
  ];

  for (const [pattern, shape] of patterns) {
    const match = value.match(pattern);
    if (match) {
      const label = match[2] ?? match[1];
      const quoted = label.startsWith('"') && label.endsWith('"');
      if (quoted ? label.slice(1, -1).includes('"') : /-->|[\[\]{}"]/.test(label)) return undefined;
      return { id: match[1], label: decodeMermaidLabel(label), shape };
    }
  }
  return undefined;
}

function decodeMermaidLabel(value) {
  const label = value.startsWith('"') && value.endsWith('"')
    ? value.slice(1, -1)
    : value;
  const entities = {
    '&quot;': '"', '&amp;': '&', '#quot;': '"', '#amp;': '&', '#124;': '|', '#35;': '#',
  };
  return label.replace(/&(?:quot|amp);|#(?:quot|amp|124|35);/g, (entity) => entities[entity]);
}

export function parseMermaid(source) {
  const unsupported = [];
  const declarations = [];
  const rawConnections = [];
  const lines = source.split(/\r?\n/);
  let hasDeclaration = false;

  function noteUnsupported(lineNumber, text, reason) {
    unsupported.push({ line: lineNumber, text: text.trim(), reason });
  }

  function registerToken(token, lineNumber) {
    const node = parseNodeToken(token);
    if (!node) {
      noteUnsupported(lineNumber, token, 'Unsupported node syntax.');
      return undefined;
    }
    declarations.push({ ...node, lineNumber });
    return node.id;
  }

  lines.forEach((line, index) => {
    const lineNumber = index + 1;
    const text = line.trim();
    if (!text) return;

    if (/^(flowchart|graph)\s+(TB|TD|BT|RL|LR)\s*;?$/i.test(text)) {
      hasDeclaration = true;
      return;
    }
    if (/^(flowchart|graph)\b/i.test(text)) {
      noteUnsupported(lineNumber, text, 'Only standard flowchart direction declarations are supported.');
      return;
    }
    // Style lines only set colors. The Element types come from the Flow structure.
    if (/^classDef\s+[A-Za-z0-9_-]+\s+[^\s>-][^>]*;?$/.test(text)
      || /^class\s+[A-Za-z0-9_,-]+\s+[A-Za-z0-9_-]+\s*;?$/.test(text)
      || /^style\s+[A-Za-z0-9_-]+\s+[^\s>-][^>]*;?$/.test(text)) return;
    if (parseNodeToken(text)) {
      registerToken(text, lineNumber);
      return;
    }

    let sourceToken;
    let targetToken;
    let label = '';
    let edgeMatch = text.match(/^(.+?)\s*-->\s*\|([^|]*)\|\s*(.+?)\s*;?$/);
    if (edgeMatch) {
      [, sourceToken, label, targetToken] = edgeMatch;
    } else {
      edgeMatch = text.match(/^(.+?)\s*--(?!\s*>)\s*([^|]+?)\s*-->\s*(.+?)\s*;?$/);
      if (edgeMatch) {
        [, sourceToken, label, targetToken] = edgeMatch;
      } else {
        edgeMatch = text.match(/^(.+?)\s*-->\s*(.+?)\s*;?$/);
        if (edgeMatch) [, sourceToken, targetToken] = edgeMatch;
      }
    }

    if (edgeMatch) {
      const from = registerToken(sourceToken, lineNumber);
      const to = registerToken(targetToken, lineNumber);
      if (from && to) rawConnections.push({ from, to, label: decodeMermaidLabel(label.trim()) });
      return;
    }

    noteUnsupported(lineNumber, text, 'Unsupported Mermaid flowchart syntax.');
  });

  if (!hasDeclaration) {
    unsupported.unshift({
      line: 0,
      text: '',
      reason: 'A flowchart or graph direction declaration is required.',
    });
  }

  const nodeMap = new Map();
  for (const declaration of declarations) {
    const existing = nodeMap.get(declaration.id);
    if (existing?.shape === 'plain' && declaration.shape !== 'plain') {
      nodeMap.set(declaration.id, declaration);
      continue;
    }
    if (existing && declaration.shape === 'plain' && existing.shape !== 'plain') {
      continue;
    }
    if (existing && (existing.label !== declaration.label || existing.shape !== declaration.shape)) {
      noteUnsupported(
        declaration.lineNumber,
        declaration.id,
        'Repeated node declarations with conflicting labels or shapes are not supported.',
      );
      continue;
    }
    nodeMap.set(declaration.id, declaration);
  }

  const nodes = [...nodeMap.values()].map((node) => ({
    id: node.id,
    type: 'action',
    label: node.label,
    details: defaultDetails(),
    position: { x: 80, y: 80 },
    shape: node.shape,
  }));
  const nodeIds = new Set(nodes.map((node) => node.id));
  const connections = rawConnections
    .filter((connection) => nodeIds.has(connection.from) && nodeIds.has(connection.to))
    .map((connection, index) => ({
      id: `mermaid-connection-${index + 1}`,
      ...connection,
    }));

  const { outgoing, incoming } = createAdjacency(nodes, connections);
  const sources = nodes.filter((node) => (incoming.get(node.id) ?? []).length === 0);
  const inferenceIssues = [];
  if (sources.length !== 1) {
    inferenceIssues.push({
      code: 'source-count',
      message: `Expected one source node; found ${sources.length}. Choose the Start node during review.`,
      nodeIds: sources.map((node) => node.id),
    });
  }

  for (const node of nodes) {
    const incomingCount = (incoming.get(node.id) ?? []).length;
    const outgoingCount = (outgoing.get(node.id) ?? []).length;
    if (sources.length === 1 && sources[0].id === node.id) {
      if (outgoingCount === 0) {
        inferenceIssues.push({
          code: 'isolated-source',
          nodeId: node.id,
          message: `Isolated node "${node.label}" could be Start or End; choose its type during review.`,
        });
        continue;
      }
      node.type = 'start';
    } else if (node.shape === 'decision' || outgoingCount > 1) {
      node.type = 'decision';
    } else if (outgoingCount === 0 && incomingCount > 0) {
      node.type = 'end';
    } else if (outgoingCount === 1) {
      node.type = 'action';
    } else {
      inferenceIssues.push({
        code: 'ambiguous-type',
        nodeId: node.id,
        message: `Could not infer a type for "${node.label}"; choose one during review.`,
      });
    }

    if (node.shape === 'stadium' && node.type !== 'start' && node.type !== 'end') {
      inferenceIssues.push({
        code: 'shape-type-conflict',
        nodeId: node.id,
        message: `The terminator shape on "${node.label}" conflicts with its inferred topology; review its type.`,
      });
    }
  }

  const project = {
    version: PROJECT_VERSION,
    name: 'Imported Mermaid flow',
    nodes: nodes.map(({ shape, ...node }) => node),
    connections,
  };
  layoutProject(project);

  return { project, unsupported, inferenceIssues };
}

export function buildMarkdown(project) {
  const issues = validateProject(project);
  if (issues.length) {
    throw new Error(`Cannot export an invalid flow: ${issues[0].message}`);
  }

  const nodeById = new Map(project.nodes.map((node) => [node.id, node]));
  const lines = [
    `# ${project.name || 'Untitled skill'}`,
    '',
    '## Execution rules',
    '',
    'Begin at the Start node. Follow each connection to the next node. At an Action, perform its instructions before following its single outgoing connection. At a Decision, evaluate its prompt and follow exactly one matching, labeled outcome. If no outcome can be selected confidently, pause and ask a human; do not guess.',
    '',
    'Follow loop connections as directed. Every loop must have an explicit Decision outcome that exits the repeated path.',
  ];

  for (const node of project.nodes.filter((candidate) => candidate.type === 'decision')) {
    if (node.details.loopLimit !== '' && node.details.loopLimit !== undefined) {
      lines.push(`Pause and ask a human if the loop controlled by "${node.label}" exceeds ${node.details.loopLimit} iterations.`);
    }
  }

  lines.push('', '## Flow steps', '');
  for (const node of project.nodes) {
    lines.push(`### ${node.id}: ${node.label} (${node.type})`, '');
    if (node.type === 'action' && node.details.instructions.trim()) {
      lines.push(node.details.instructions.trim(), '');
    }
    if (node.type === 'decision' && node.details.prompt.trim()) {
      lines.push(node.details.prompt.trim(), '');
    }

    const outgoing = project.connections.filter((connection) => connection.from === node.id);
    if (outgoing.length) {
      lines.push('Next:');
      for (const connection of outgoing) {
        const target = nodeById.get(connection.to);
        const label = connection.label.trim() ? `When "${connection.label.trim()}": ` : '';
        lines.push(`- ${label}go to **${target.id}: ${target.label}**`);
      }
      lines.push('');
    }
  }

  return lines.join('\n').trimEnd() + '\n';
}

export function loadProject() {
  const stored = globalThis.localStorage?.getItem(STORAGE_KEY);
  if (!stored) return createProject();
  return normalizeProject(JSON.parse(stored));
}

export function saveProject(project) {
  globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(project));
}

export function downloadText(filename, content, mimeType = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
