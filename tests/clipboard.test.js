import { describe, expect, it } from 'vitest';
import {
  copySubtree, createModel, cutSubtree, moveDown, moveSide, moveUp, paste, rename, toggleType,
} from '../src/model.js';

// start -> n1 -> n2 (decision) -> n3, n4
function sample() {
  const m = createModel();
  moveDown(m); // n1
  moveDown(m); // n2
  rename(m, 'Check');
  moveDown(m); // n3
  moveSide(m, 1); // n4, n2 becomes a decision
  return m;
}

describe('cut, copy, paste', () => {
  it('cut removes the element and all elements below it', () => {
    const m = sample();
    m.selected = 'n2';
    cutSubtree(m);
    expect(Object.keys(m.nodes)).toEqual(['start', 'n1']);
    expect(m.nodes.n1.children).toEqual([]);
    expect(m.selected).toBe('n1');
  });

  it('cut selects a neighbor option when there is one', () => {
    const m = sample();
    m.selected = 'n3';
    cutSubtree(m);
    expect(m.selected).toBe('n4');
  });

  it('refuses to cut Start', () => {
    const m = sample();
    m.selected = 'start';
    expect(cutSubtree(m)).toMatch(/cannot be cut/);
    expect(Object.keys(m.nodes)).toHaveLength(5);
  });

  it('pastes a cut subtree below the selected element, with new ids', () => {
    const m = sample();
    m.selected = 'n2';
    const clip = copySubtree(m);
    cutSubtree(m);
    paste(m, clip);
    const root = m.nodes[m.selected];
    expect(root).toMatchObject({ name: 'Check', type: 'decision', parent: 'n1' });
    expect(root.children).toHaveLength(2);
    expect(root.children.every((id) => m.nodes[id].parent === root.id)).toBe(true);
    expect(Object.keys(m.nodes)).toHaveLength(5);
  });

  it('copy keeps the original, and pastes can repeat', () => {
    const m = sample();
    m.selected = 'n3';
    const clip = copySubtree(m);
    paste(m, clip);
    moveUp(m);
    paste(m, clip);
    expect(Object.keys(m.nodes)).toHaveLength(7);
    expect(m.nodes.n3.type).toBe('decision');
  });

  it('adds the clip as one more option when the element has a next step', () => {
    const m = sample();
    m.selected = 'n4';
    const clip = copySubtree(m);
    m.selected = 'n1';
    paste(m, clip);
    expect(m.nodes.n1).toMatchObject({ type: 'decision', children: ['n2', m.selected] });
  });

  it('pastes a copy of Start as an action', () => {
    const m = sample();
    m.selected = 'start';
    const clip = copySubtree(m);
    m.selected = 'n3';
    paste(m, clip);
    expect(m.nodes[m.selected].type).toBe('action');
    expect(Object.keys(m.nodes)).toHaveLength(10);
  });

  it.each([
    ['without a clip', (m) => paste(m, null), /Nothing to paste/],
    ['below an end', (m) => { m.selected = 'n3'; toggleType(m); toggleType(m); return paste(m, copySubtree(m)); }, /end has no next step/],
    ['a second next step on Start', (m) => { m.selected = 'start'; return paste(m, { root: 'x', nodes: [{ id: 'x', type: 'action', name: '', parent: null, children: [] }] }); }, /Start has one next step/],
  ])('refuses to paste %s', (_, act, message) => {
    const m = sample();
    expect(act(m)).toMatch(message);
  });
});
