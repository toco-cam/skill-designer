import { describe, expect, it } from 'vitest';
import {
  buildMarkdown,
  createConnection,
  createNode,
  createProject,
  normalizeProject,
  parseMermaid,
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

  it('requires unique, non-empty decision outcomes', () => {
    const project = createLoopProject();
    project.connections[1].label = 'ready';

    expect(validateProject(project).map(({ code }) => code)).toContain('decision-labels');
  });

  it('requires an explicit decision exit from every loop', () => {
    const project = createLoopProject({ withExit: false });

    expect(validateProject(project).map(({ code }) => code)).toContain('loop-exit');
  });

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
