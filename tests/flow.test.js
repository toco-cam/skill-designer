import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildMarkdown,
  createConnection,
  createNode,
  createProject,
  layoutProject,
  loadProject,
  normalizeProject,
  parseMermaid,
  saveProject,
  toMermaid,
  validateProject,
} from '../src/flow.js';

function createLoopProject({ withExit = true } = {}) {
  const start = createNode('start', 'Start', { x: 0, y: 0 }, 'start');
  const decision = createNode(
    'decision',
    'Ready?',
    { x: 300, y: 0 },
    'ready',
  );
  const action = createNode('action', 'Retry', { x: 300, y: 180 }, 'retry');
  const end = createNode('end', 'Finish', { x: 600, y: 0 }, 'finish');
  decision.details.prompt = 'Check whether the work is ready.';

  const connections = [
    createConnection(start.id, decision.id),
    createConnection(decision.id, action.id, 'not yet'),
    createConnection(action.id, decision.id),
  ];
  if (withExit) connections.push(createConnection(decision.id, end.id, 'ready'));

  return {
    version: 1,
    name: 'Retry flow',
    nodes: [start, decision, action, end],
    connections,
  };
}

describe('automatic layout', () => {
  it('starts a new Flow with forward successors below their predecessors', () => {
    const project = createProject();
    const positions = Object.fromEntries(project.nodes.map((node) => [node.id, node.position]));

    expect(positions.action.y).toBeGreaterThan(positions.start.y);
    expect(positions.finish.y).toBeGreaterThan(positions.action.y);
  });

  it('places each forward successor below its predecessor', () => {
    const project = createProject();

    layoutProject(project);

    const positions = Object.fromEntries(project.nodes.map((node) => [node.id, node.position]));
    expect(positions.action.y).toBeGreaterThan(positions.start.y);
    expect(positions.finish.y).toBeGreaterThan(positions.action.y);
  });

  it('places a shared successor below both paths of different lengths', () => {
    const project = createProject();
    project.nodes[1].type = 'decision';
    project.nodes.push(createNode('action', 'Long path', undefined, 'long'));
    project.connections = [
      createConnection('start', 'action'),
      createConnection('action', 'finish', 'short'),
      createConnection('action', 'long', 'long'),
      createConnection('long', 'finish'),
    ];

    layoutProject(project);

    const positions = Object.fromEntries(project.nodes.map((node) => [node.id, node.position]));
    expect(positions.finish.y).toBeGreaterThan(positions.long.y);
    expect(project.nodes.filter(({ id }) => id === 'finish')).toHaveLength(1);
  });

  it('moves a rejoining successor out of the direct branch corridor', () => {
    const project = createProject();
    project.nodes[1].type = 'decision';
    project.nodes.push(
      createNode('action', 'First branch', undefined, 'first-branch'),
      createNode('action', 'Shared successor', undefined, 'shared'),
    );
    project.connections = [
      createConnection('start', 'action'),
      createConnection('action', 'first-branch', 'work'),
      createConnection('first-branch', 'shared'),
      createConnection('action', 'shared', 'skip'),
      createConnection('shared', 'finish'),
    ];

    layoutProject(project);

    const positions = Object.fromEntries(project.nodes.map((node) => [node.id, node.position]));
    expect(positions.shared.y).toBeGreaterThan(positions['first-branch'].y);
    expect(positions.shared.x).not.toBe(positions['first-branch'].x);
    expect(positions.finish.x).toBe(positions.shared.x);
  });

  it('keeps Decision outcomes in their saved left-to-right order', () => {
    const project = createProject();
    project.nodes[1].type = 'decision';
    project.nodes.push(
      createNode('action', 'Left', undefined, 'left'),
      createNode('action', 'Left again', undefined, 'left-again'),
      createNode('end', 'Right', undefined, 'right'),
    );
    project.connections = [
      createConnection('start', 'action'),
      createConnection('action', 'left', 'first'),
      createConnection('action', 'right', 'second'),
      createConnection('left', 'left-again'),
      createConnection('left-again', 'finish'),
    ];

    layoutProject(project);

    const positions = Object.fromEntries(project.nodes.map((node) => [node.id, node.position]));
    expect(positions.left.x).toBeLessThan(positions.right.x);
    expect(positions['left-again'].x).toBeLessThan(positions.right.x);
  });

  it('does not move the Flow when a Loop back edge is added', () => {
    const project = createLoopProject();
    const backEdge = project.connections.splice(2, 1)[0];
    layoutProject(project);
    const before = project.nodes.map(({ position }) => ({ ...position }));

    project.connections.splice(2, 0, backEdge);
    layoutProject(project);

    expect(project.nodes.map(({ position }) => position)).toEqual(before);
    const positions = Object.fromEntries(project.nodes.map((node) => [node.id, node.position]));
    expect(positions.retry.y).toBeGreaterThan(positions.ready.y);
    expect(positions.finish.y).toBeGreaterThan(positions.ready.y);
  });

  it('keeps a longer second Decision branch to the right of the first', () => {
    const project = createProject();
    project.nodes[1].type = 'decision';
    project.nodes.push(
      createNode('end', 'First', undefined, 'first'),
      createNode('action', 'Second', undefined, 'second'),
    );
    project.connections = [
      createConnection('start', 'action'),
      createConnection('action', 'first', 'first'),
      createConnection('action', 'second', 'second'),
      createConnection('second', 'finish'),
    ];

    layoutProject(project);

    const positions = Object.fromEntries(project.nodes.map((node) => [node.id, node.position]));
    expect(positions.finish.x).toBeGreaterThan(positions.first.x);
  });

  it('repeats the same layout after text and saved position changes', () => {
    const project = createLoopProject();
    layoutProject(project);
    const before = project.nodes.map(({ position }) => ({ ...position }));

    project.nodes[1].label = 'A different question';
    project.nodes[1].details.prompt = 'Different instructions';
    project.connections[0].label = 'Different text';
    project.nodes.forEach((node) => { node.position = { x: 9000, y: 1 }; });
    layoutProject(project);

    expect(project.nodes.map(({ position }) => position)).toEqual(before);
  });

  it('recalculates the hierarchy after an Element is inserted', () => {
    const project = createProject();
    layoutProject(project);
    const previousFinishY = project.nodes.find(({ id }) => id === 'finish').position.y;
    project.nodes.push(createNode('action', 'Added', undefined, 'added'));
    project.connections = [
      createConnection('start', 'action'),
      createConnection('action', 'added'),
      createConnection('added', 'finish'),
    ];

    layoutProject(project);

    const positions = Object.fromEntries(project.nodes.map((node) => [node.id, node.position]));
    expect(positions.added.y).toBeGreaterThan(positions.action.y);
    expect(positions.finish.y).toBeGreaterThan(positions.added.y);
    expect(positions.finish.y).toBeGreaterThan(previousFinishY);
  });
});

describe('flow validation', () => {
  it('accepts the starter project', () => {
    expect(validateProject(createProject())).toEqual([]);
  });

  it('starts a new flow with an Action between Start and End', () => {
    const project = createProject();
    const first = project.connections.find(({ from }) => from === 'start');
    const action = project.nodes.find(({ id }) => id === first.to);
    const next = project.connections.find(({ from }) => from === action.id);

    expect(action.type).toBe('action');
    expect(project.nodes.find(({ id }) => id === next.to).type).toBe('end');
  });

  it('rejects a Start that leads directly to End', () => {
    const project = createProject();
    project.connections[0].to = 'finish';

    expect(validateProject(project).map(({ code }) => code)).toContain('start-target');
    expect(() => buildMarkdown(project)).toThrow('Cannot export an invalid flow');
  });

  it('rejects an incoming path to Start', () => {
    const project = createLoopProject();
    project.connections.push(createConnection('retry', 'start'));

    expect(validateProject(project).map(({ code }) => code)).toContain('start-incoming');
  });

  it('requires exactly one Start and at least one End', () => {
    const project = createProject();
    project.nodes = project.nodes.filter(({ type }) => type !== 'end');
    project.nodes.push(createNode('start', 'Another Start', { x: 0, y: 0 }, 'another'));

    expect(validateProject(project).map(({ code }) => code)).toEqual(
      expect.arrayContaining(['start-count', 'end-count']),
    );
  });

  it('requires exactly one outgoing path from Start and Action', () => {
    const project = createProject();
    project.connections.push(createConnection('start', 'action'));
    project.connections = project.connections.filter(({ from }) => from !== 'action');

    expect(validateProject(project).filter(({ code }) => code === 'outgoing-count')
      .map(({ nodeId }) => nodeId)).toEqual(['start', 'action']);
  });

  it('rejects outgoing paths from End', () => {
    const project = createProject();
    project.connections.push(createConnection('finish', 'action'));

    expect(validateProject(project).map(({ code }) => code)).toContain('end-outgoing');
  });

  it('requires at least two outcomes from a Decision', () => {
    const project = createLoopProject({ withExit: false });

    expect(validateProject(project).map(({ code }) => code)).toContain('decision-branches');
  });

  it('requires unique, non-empty decision outcomes', () => {
    const project = createLoopProject();
    project.connections[1].label = 'ready';

    expect(validateProject(project).map(({ code }) => code)).toContain('decision-labels');
  });

  it('rejects blank and case-insensitive duplicate Decision outcomes', () => {
    const project = createLoopProject();
    project.connections[1].label = '  ';
    expect(validateProject(project).map(({ code }) => code)).toContain('decision-labels');
    project.connections[1].label = ' READY ';
    expect(validateProject(project).map(({ code }) => code)).toContain('decision-labels');
  });

  it('requires an explicit decision exit from every loop', () => {
    const project = createLoopProject({ withExit: false });

    expect(validateProject(project).map(({ code }) => code)).toContain('loop-exit');
  });

  it('rejects a loop without an exit even when it shares Elements with an exiting loop', () => {
    const project = createLoopProject();
    project.connections.push(createConnection('retry', 'retry'));

    expect(validateProject(project).map(({ code }) => code)).toContain('loop-exit');
  });

  it('accepts a Decision self-loop with an outcome that leaves it', () => {
    const project = createProject();
    project.nodes[1].type = 'decision';
    project.connections[1].label = 'finished';
    project.connections.push(createConnection('action', 'action', 'repeat'));

    expect(validateProject(project)).toEqual([]);
  });

  it('does not count a missing endpoint as a loop exit', () => {
    const project = createLoopProject({ withExit: false });
    project.connections.push(createConnection('ready', 'missing', 'exit'));

    expect(validateProject(project).map(({ code }) => code)).toContain('loop-exit');
  });

  it('validates a branching flow whose Decisions all have exits promptly', () => {
    const project = createProject();
    project.nodes = project.nodes.filter(({ type }) => type !== 'action');
    project.connections = [createConnection('start', 'decision-0')];
    for (let index = 0; index < 10; index += 1) {
      project.nodes.push(createNode('decision', `Decision ${index}`, { x: 0, y: 0 }, `decision-${index}`));
      for (let target = 0; target < 10; target += 1) {
        if (target !== index) {
          project.connections.push(createConnection(`decision-${index}`, `decision-${target}`, `Option ${target}`));
        }
      }
      project.connections.push(createConnection(`decision-${index}`, 'finish', 'Finish'));
    }

    expect(validateProject(project)).toEqual([]);
  }, 1000);

  it('validates branching loops with a shared exit promptly', () => {
    const project = createProject();
    project.nodes = project.nodes.filter(({ type }) => type !== 'action');
    project.nodes.push(createNode('decision', 'Exit', { x: 0, y: 0 }, 'exit'));
    project.connections = [
      createConnection('start', 'decision-0'),
      createConnection('exit', 'decision-0', 'repeat'),
      createConnection('exit', 'finish', 'finish'),
    ];
    for (let index = 0; index < 11; index += 1) {
      project.nodes.push(createNode('decision', `Decision ${index}`, { x: 0, y: 0 }, `decision-${index}`));
      for (let target = 0; target < 11; target += 1) {
        if (target !== index) {
          project.connections.push(createConnection(`decision-${index}`, `decision-${target}`, `Option ${target}`));
        }
      }
      project.connections.push(createConnection(`decision-${index}`, 'exit', 'Exit'));
    }

    expect(validateProject(project)).toEqual([]);
  }, 1000);

  it('requires a name for each step', () => {
    const project = createProject();
    project.nodes[0].label = ' ';

    expect(validateProject(project).map(({ code }) => code)).toContain('empty-label');
  });
});

describe('skill exports', () => {
  it('exports a valid Flow as a top-down Mermaid flowchart', () => {
    expect(toMermaid(createProject())).toMatch(/^flowchart TD\n/);
  });

  it('includes instructions and loop limits in executable Markdown', () => {
    const project = createLoopProject();
    project.nodes.find(({ id }) => id === 'retry').details.instructions = 'Repeat the work.';
    project.nodes.find(({ id }) => id === 'ready').details.loopLimit = '4';

    const markdown = buildMarkdown(project);

    expect(markdown).toContain('Repeat the work.');
    expect(markdown).toContain('exceeds 4 iterations');
    expect(markdown).toContain('When "ready": go to **finish: Finish**');
  });

  it('rejects executable Markdown for an invalid flow', () => {
    expect(() => buildMarkdown(createLoopProject({ withExit: false })))
      .toThrow('Cannot export an invalid flow');
  });

  it('round-trips Mermaid labels containing quotes, ampersands, and pipes', () => {
    const project = createLoopProject();
    project.nodes.find(({ id }) => id === 'ready').label = 'Ready & "good"?';
    project.connections.find(({ label }) => label === 'ready').label = 'yes|go';

    const imported = parseMermaid(toMermaid(project));

    expect(imported.unsupported).toEqual([]);
    expect(imported.inferenceIssues).toEqual([]);
    expect(imported.project.nodes.find(({ id }) => id === 'ready').label)
      .toBe('Ready & "good"?');
    expect(imported.project.connections.find(({ to }) => to === 'finish').label)
      .toBe('yes|go');
  });

  it('preserves literal Mermaid entity text in Element and outcome labels', () => {
    const project = createLoopProject();
    project.nodes.find(({ id }) => id === 'retry').label = 'Literal #quot; &amp;';
    project.connections.find(({ label }) => label === 'ready').label = 'literal #124; &amp;';

    const imported = parseMermaid(toMermaid(project));

    expect(imported.project.nodes.find(({ id }) => id === 'retry').label).toBe('Literal #quot; &amp;');
    expect(imported.project.connections.find(({ to }) => to === 'finish').label).toBe('literal #124; &amp;');
  });

  it('round-trips an Action label that contains a Mermaid arrow', () => {
    const project = createProject();
    project.nodes.find(({ id }) => id === 'action').label = 'Input --> output';

    const imported = parseMermaid(toMermaid(project));

    expect(imported.unsupported).toEqual([]);
    expect(imported.project.nodes.find(({ id }) => id === 'action').label).toBe('Input --> output');
  });
});

describe('project import', () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each(['TD', 'TB', 'BT', 'LR', 'RL'])(
    'normalizes a %s Mermaid Loop and preserves ordered Decision outcomes',
    (direction) => {
      const source = `flowchart ${direction}
        start([Start]) --> work[Work]
        work --> choice{Ready?}
        choice -->|retry| work
        choice -->|done| finish([Finish])`;
      const imported = parseMermaid(source);
      const roundTrip = parseMermaid(toMermaid(imported.project));
      const positions = Object.fromEntries(imported.project.nodes.map(({ id, position }) => [id, position]));

      expect(imported.unsupported).toEqual([]);
      expect(imported.inferenceIssues).toEqual([]);
      expect(positions.work.y).toBeGreaterThan(positions.start.y);
      expect(positions.choice.y).toBeGreaterThan(positions.work.y);
      expect(positions.finish.y).toBeGreaterThan(positions.choice.y);
      expect(roundTrip.project.nodes.find(({ id }) => id === 'work').label).toBe('Work');
      expect(roundTrip.project.connections.map(({ from, to, label }) => ({ from, to, label })))
        .toEqual([
          { from: 'start', to: 'work', label: '' },
          { from: 'work', to: 'choice', label: '' },
          { from: 'choice', to: 'work', label: 'retry' },
          { from: 'choice', to: 'finish', label: 'done' },
        ]);
      expect(roundTrip.unsupported).toEqual([]);
      expect(roundTrip.inferenceIssues).toEqual([]);
    },
  );

  it('reports a chained Mermaid edge instead of treating it as a node label', () => {
    const result = parseMermaid('flowchart LR\nA[First] --> B[Second] --> C[Third]');

    expect(result.unsupported).toEqual(expect.arrayContaining([
      expect.objectContaining({ line: 2 }),
    ]));
  });

  it('preserves an existing invalid versioned draft through browser storage', () => {
    const project = createProject();
    project.connections[0].to = 'finish';
    const storage = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (key) => storage.get(key),
      setItem: (key, value) => storage.set(key, value),
    });

    saveProject(project);
    const loaded = loadProject();
    expect(loaded).toEqual(project);
    expect(validateProject(loaded).map(({ code }) => code)).toContain('start-target');
  });

  it('rejects IDs that cannot be safely represented in Mermaid', () => {
    const project = createProject();
    project.nodes[0].id = 'bad id';

    expect(() => normalizeProject(project)).toThrow('valid ID');
  });

  it('normalizes malformed detail fields to editable strings', () => {
    const project = createProject();
    project.nodes[0].details = { instructions: 5, prompt: null, loopLimit: 3 };

    expect(normalizeProject(project).nodes[0].details).toEqual({
      instructions: '',
      prompt: '',
      loopLimit: '3',
    });
  });
});
