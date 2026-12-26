import { describe, expect, it } from 'vitest';
import { createHistory } from '../src/history.js';
import { createModel, moveDown, moveUp, rename, toggleType } from '../src/model.js';

describe('undo history', () => {
  it('undoes changes one by one, with the selection of that time', () => {
    const m = createModel();
    const h = createHistory();
    h.run(m, () => moveDown(m));
    h.run(m, () => toggleType(m));
    h.run(m, () => rename(m, 'Check'));
    h.undo(m);
    expect(m.nodes.n1).toMatchObject({ name: '', type: 'decision' });
    h.undo(m);
    expect(m.nodes.n1.type).toBe('action');
    h.undo(m);
    expect(Object.keys(m.nodes)).toEqual(['start']);
    expect(m.selected).toBe('start');
    expect(h.undo(m)).toMatch(/Nothing to undo/);
  });

  it('does not record moves that only change the selection', () => {
    const m = createModel();
    const h = createHistory();
    h.run(m, () => moveDown(m));
    h.run(m, () => moveUp(m));
    h.run(m, () => moveDown(m));
    h.undo(m);
    expect(Object.keys(m.nodes)).toEqual(['start']);
  });

  it('restores the id counter, so ids stay short', () => {
    const m = createModel();
    const h = createHistory();
    h.run(m, () => moveDown(m));
    h.undo(m);
    h.run(m, () => moveDown(m));
    expect(m.selected).toBe('n1');
    expect(Object.keys(m.nodes)).toEqual(['start', 'n1']);
  });
});
