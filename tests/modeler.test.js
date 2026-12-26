import { describe, expect, it } from 'vitest';
import { createModel, layout, moveDown, moveSide, moveUp, remove, rename, reset, setCaption, toMermaid, toggleType } from '../src/model.js';

const sel = (m) => m.nodes[m.selected];

describe('keyboard modeler', () => {
  it('starts with only the Start element selected', () => {
    const m = createModel();
    expect(Object.keys(m.nodes)).toEqual(['start']);
    expect(m.selected).toBe('start');
  });

  it('down creates a next step, then navigates to it', () => {
    const m = createModel();
    moveDown(m);
    const first = m.selected;
    expect(sel(m)).toMatchObject({ type: 'action', parent: 'start' });
    moveUp(m);
    moveDown(m);
    expect(m.selected).toBe(first);
    expect(Object.keys(m.nodes)).toHaveLength(2);
  });

  it('left and right add options and make the parent a decision', () => {
    const m = createModel();
    moveDown(m);
    const parent = m.selected;
    moveDown(m);
    const middle = m.selected;
    moveSide(m, 1);
    const right = m.selected;
    moveSide(m, -1);
    expect(m.selected).toBe(middle);
    moveSide(m, -1);
    expect(m.nodes[parent].type).toBe('decision');
    expect(m.nodes[parent].children).toEqual([m.selected, middle, right]);
  });

  it('refuses options directly after Start', () => {
    const m = createModel();
    moveDown(m);
    expect(moveSide(m, 1)).toMatch(/Start/);
    expect(m.nodes.start.children).toHaveLength(1);
  });

  it('t toggles the type, but not on Start or on a decision with options', () => {
    const m = createModel();
    expect(toggleType(m)).toMatch(/Start/);
    moveDown(m);
    toggleType(m);
    expect(sel(m).type).toBe('decision');
    moveDown(m);
    moveSide(m, 1);
    moveUp(m);
    expect(toggleType(m)).toMatch(/stays a decision/);
    expect(sel(m).type).toBe('decision');
  });

  it('rename trims the name', () => {
    const m = createModel();
    moveDown(m);
    rename(m, '  Ask user  ');
    expect(sel(m).name).toBe('Ask user');
  });

  it('layout aligns a parent left, over its first option', () => {
    const m = createModel();
    moveDown(m);
    const parent = m.selected;
    moveDown(m);
    moveSide(m, 1);
    const { positions, columns } = layout(m);
    expect(columns).toBe(2);
    expect(positions[parent]).toEqual({ x: 0, y: 1 });
    expect(positions.start).toEqual({ x: 0, y: 0 });
  });
});

describe('toMermaid', () => {
  it('writes nodes with their shapes, then the edges', () => {
    const m = createModel();
    moveDown(m);
    rename(m, 'Say "hi"');
    moveDown(m);
    moveSide(m, 1);
    expect(toMermaid(m)).toBe([
      'flowchart TD',
      '  start(("Start"))',
      '  n1{"Say #quot;hi#quot;"}',
      '  n2["Action"]',
      '  n3["Action"]',
      '  start --> n1',
      '  n1 --> n2',
      '  n1 --> n3',
    ].join('\n'));
  });
});

describe('renaming Start', () => {
  it('uses the new name, and falls back to "Start" when empty', () => {
    const m = createModel();
    rename(m, 'Receive request');
    expect(toMermaid(m)).toContain('start(("Receive request"))');
    rename(m, '   ');
    expect(toMermaid(m)).toContain('start(("Start"))');
  });
});

describe('end element', () => {
  it('t cycles action -> decision -> end -> action on a leaf', () => {
    const m = createModel();
    moveDown(m);
    toggleType(m);
    toggleType(m);
    expect(sel(m).type).toBe('end');
    toggleType(m);
    expect(sel(m).type).toBe('action');
  });

  it('skips end when the element has a next step', () => {
    const m = createModel();
    moveDown(m);
    moveDown(m);
    moveUp(m);
    toggleType(m);
    expect(sel(m).type).toBe('decision');
    toggleType(m);
    expect(sel(m).type).toBe('action');
  });

  it('has no next step, and shows as a double circle in Mermaid', () => {
    const m = createModel();
    moveDown(m);
    toggleType(m);
    toggleType(m);
    expect(moveDown(m)).toMatch(/no next step/);
    expect(sel(m).children).toHaveLength(0);
    expect(toMermaid(m)).toContain('n1((("End")))');
  });
});

describe('delete', () => {
  it('refuses to delete Start', () => {
    const m = createModel();
    expect(remove(m)).toMatch(/Start/);
    expect(m.nodes.start).toBeDefined();
  });

  it('removes a leaf and selects the previous step', () => {
    const m = createModel();
    moveDown(m);
    remove(m);
    expect(Object.keys(m.nodes)).toEqual(['start']);
    expect(m.selected).toBe('start');
  });

  it('moves the next steps up to the place of the removed element', () => {
    const m = createModel();
    moveDown(m); // n1
    moveDown(m); // n2
    moveDown(m); // n3
    moveUp(m);
    remove(m);
    expect(m.nodes.n1.children).toEqual(['n3']);
    expect(m.nodes.n3.parent).toBe('n1');
    expect(m.selected).toBe('n3');
  });

  it('selects a neighbor option after deleting an option', () => {
    const m = createModel();
    moveDown(m); // n1
    moveDown(m); // n2
    moveSide(m, 1); // n3
    remove(m);
    expect(m.nodes.n1.children).toEqual(['n2']);
    expect(m.selected).toBe('n2');
  });

  it('makes the parent a decision when options move up to an action', () => {
    const m = createModel();
    moveDown(m); // n1
    moveDown(m); // n2
    moveDown(m); // n3
    moveSide(m, 1); // n4, n2 becomes a decision
    moveUp(m);
    remove(m);
    expect(m.nodes.n1).toMatchObject({ type: 'decision', children: ['n3', 'n4'] });
  });

  it('refuses to give Start several next steps', () => {
    const m = createModel();
    moveDown(m);
    moveDown(m);
    moveSide(m, 1);
    moveUp(m);
    expect(remove(m)).toMatch(/one next step/);
    expect(m.nodes.n1).toBeDefined();
  });
});

describe('line captions', () => {
  it('stores a trimmed caption and writes it into the Mermaid edge', () => {
    const m = createModel();
    moveDown(m);
    moveDown(m);
    setCaption(m, 'n2', '  yes  ');
    expect(m.nodes.n2.caption).toBe('yes');
    expect(toMermaid(m)).toContain('n1 -->|"yes"| n2');
    expect(toMermaid(m)).toContain('start --> n1');
  });

  it('removes the caption when it is empty', () => {
    const m = createModel();
    moveDown(m);
    setCaption(m, 'n1', 'go');
    setCaption(m, 'n1', ' ');
    expect(toMermaid(m)).toContain('start --> n1');
  });
});

describe('reset', () => {
  it('goes back to a single Start element', () => {
    const m = createModel();
    moveDown(m);
    rename(m, 'x');
    reset(m);
    expect(m).toEqual(createModel());
  });
});
