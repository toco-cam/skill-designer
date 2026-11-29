import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildMarkdown,
  createConnection,
  createNode,
  createProject,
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
});

describe('project import', () => {
  afterEach(() => vi.unstubAllGlobals());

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
