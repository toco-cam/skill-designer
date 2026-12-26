import { describe, expect, it } from 'vitest';
import { createModel, insert, moveDown, moveSide, setCaption, toggleType } from '../src/model.js';

describe('insert', () => {
  it('puts a new action between the selected element and its next step', () => {
    const m = createModel();
    moveDown(m); // n1
    moveDown(m); // n2
    m.selected = 'n1';
    insert(m); // n3
    expect(m.selected).toBe('n3');
    expect(m.nodes.n1.children).toEqual(['n3']);
    expect(m.nodes.n3).toMatchObject({ type: 'action', parent: 'n1', children: ['n2'] });
    expect(m.nodes.n2.parent).toBe('n3');
  });

  it('works on Start', () => {
    const m = createModel();
    moveDown(m); // n1
    m.selected = 'start';
    insert(m); // n2
    expect(m.nodes.start.children).toEqual(['n2']);
    expect(m.nodes.n2.children).toEqual(['n1']);
  });

  it('adds a next step when there is none', () => {
    const m = createModel();
    insert(m);
    expect(m.nodes.start.children).toEqual(['n1']);
    expect(m.nodes.n1.children).toEqual([]);
  });

  it('keeps the caption on the line from the selected element', () => {
    const m = createModel();
    moveDown(m); // n1
    moveDown(m); // n2
    setCaption(m, 'n2', 'yes');
    m.selected = 'n1';
    insert(m); // n3
    expect(m.nodes.n3.caption).toBe('yes');
    expect(m.nodes.n2.caption).toBeUndefined();
  });

  it('refuses on an end and on an element with several options', () => {
    const m = createModel();
    moveDown(m); // n1
    moveDown(m); // n2
    moveSide(m, 1); // n3
    m.selected = 'n1';
    expect(insert(m)).toMatch(/one next step/);
    m.selected = 'n3';
    toggleType(m);
    toggleType(m);
    expect(insert(m)).toMatch(/end has no next step/);
    expect(Object.keys(m.nodes)).toHaveLength(4);
  });
});
