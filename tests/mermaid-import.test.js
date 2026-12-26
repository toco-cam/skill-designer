import { describe, expect, it } from 'vitest';
import {
  applyMermaid, createModel, moveDown, moveSide, parseMermaid, rename, setCaption, toMermaid, toObsidian, toggleType,
} from '../src/model.js';

function sample() {
  const m = createModel();
  rename(m, 'Request');
  moveDown(m); // n1
  rename(m, 'Valid?');
  moveDown(m); // n2
  setCaption(m, 'n2', 'yes');
  moveSide(m, 1); // n3
  setCaption(m, 'n3', 'no');
  toggleType(m);
  toggleType(m); // n3 is an end
  return m;
}

describe('Mermaid import', () => {
  it('reads back what toMermaid writes', () => {
    const m = sample();
    expect(parseMermaid(toMermaid(m))).toEqual(m.nodes);
  });

  it('reads hand-written code with unquoted labels and chains', () => {
    const nodes = parseMermaid('flowchart TD\n  A((Go)) --> B[Do it] --> C{Ok?}\n  C -->|yes| D(((Done)))\n  C --> E');
    expect(nodes.start).toMatchObject({ type: 'start', name: 'Go', children: ['B'] });
    expect(nodes.C).toMatchObject({ type: 'decision', name: 'Ok?', children: ['D', 'E'] });
    expect(nodes.D).toMatchObject({ type: 'end', name: 'Done', caption: 'yes' });
    expect(nodes.E).toMatchObject({ type: 'action', name: 'E' });
  });

  it('makes an action with several next steps a decision', () => {
    const nodes = parseMermaid('flowchart TD\n  s --> a\n  a --> b\n  a --> c');
    expect(nodes.a.type).toBe('decision');
  });

  it.each([
    ['nothing', '', /first line/],
    ['a second first element', 'flowchart TD\n  a --> b\n  c --> d', /exactly one/],
    ['two incoming lines', 'flowchart TD\n  s --> a\n  s2 --> a', /more than one incoming/],
    ['a loop', 'flowchart TD\n  s --> a\n  b --> c\n  c --> b', /loop/],
    ['an end with a next step', 'flowchart TD\n  s --> e(((End)))\n  e --> x', /cannot have a next step/],
    ['options on Start', 'flowchart TD\n  s --> a\n  s --> b', /Start can have only one/],
    ['unreadable text', 'flowchart TD\n  s -> a', /Line 2/],
  ])('rejects %s', (_, text, message) => {
    expect(() => parseMermaid(text)).toThrow(message);
  });

  it('applyMermaid keeps the model when the text has an error', () => {
    const m = sample();
    const before = structuredClone(m);
    expect(applyMermaid(m, 'flowchart TD\n  s -> a')).toMatch(/Line 2/);
    expect(m).toEqual(before);
  });

  it('applyMermaid continues the id counter after imported ids', () => {
    const m = createModel();
    applyMermaid(m, 'flowchart TD\n  start --> n7');
    m.selected = 'n7';
    moveDown(m);
    expect(m.selected).toBe('n8');
  });
});

describe('toObsidian', () => {
  it('wraps the Mermaid code in a mermaid code block', () => {
    const m = createModel();
    expect(toObsidian(m)).toBe(`\`\`\`mermaid\n${toMermaid(m)}\n\`\`\``);
  });
});

describe('heading links', () => {
  it('gives elements whose name starts with "#" the internal-link class', () => {
    const m = createModel();
    rename(m, '#Overview');
    moveDown(m); // n1
    rename(m, '#Check input');
    moveDown(m); // n2
    rename(m, 'Plain');
    expect(toMermaid(m).split('\n').at(-1)).toBe('  class start,n1 internal-link;');
  });

  it('writes no class line when no name starts with "#"', () => {
    const m = createModel();
    rename(m, '#');
    expect(toMermaid(m)).not.toContain('class');
  });

  it('reads the class line back without errors', () => {
    const m = createModel();
    moveDown(m);
    rename(m, '#Check input');
    expect(parseMermaid(toMermaid(m))).toEqual(m.nodes);
  });
});
