import { describe, expect, it } from 'vitest';
import {
  applyMermaid, createModel, flowOrder, moveDown, moveSide, rename, setDetails, toMarkdown, toMermaid, toObsidian,
} from '../src/model.js';

// start -> n1 (decision) -> n2 -> n4, and n1 -> n3
function sample() {
  const m = createModel();
  rename(m, 'Request');
  moveDown(m); // n1
  rename(m, '#Check input');
  moveDown(m); // n2
  rename(m, 'Fix');
  moveSide(m, 1); // n3
  m.selected = 'n2';
  moveDown(m); // n4
  return m;
}

describe('Markdown note', () => {
  it('lists the elements depth first, options from left to right', () => {
    expect(flowOrder(sample()).map((n) => n.id)).toEqual(['start', 'n1', 'n2', 'n4', 'n3']);
  });

  it('writes one file: the Mermaid block, then a heading per link element', () => {
    const m = sample();
    rename(m, '#Next'); // n4
    setDetails(m, 'n1', 'Look at the input.\n\n');
    setDetails(m, 'n2', 'Not a link, not written.');
    expect(toMarkdown(m)).toBe([
      toObsidian(m),
      '## Check input\n\nLook at the input.',
      '## Next',
    ].join('\n\n'));
  });

  it('is only the Mermaid block when no element is a link', () => {
    const m = createModel();
    expect(toMarkdown(m)).toBe(toObsidian(m));
  });

  it('removes details that are only white space', () => {
    const m = sample();
    setDetails(m, 'n1', 'x');
    setDetails(m, 'n1', '  \n');
    expect(m.nodes.n1.details).toBeUndefined();
  });

  it('keeps details when the Mermaid code is applied, for ids that stay', () => {
    const m = sample();
    setDetails(m, 'n2', 'Keep me');
    setDetails(m, 'n3', 'Gone');
    const code = toMermaid(m).split('\n').filter((l) => !l.includes('n3')).join('\n');
    expect(applyMermaid(m, code)).toBeNull();
    expect(m.nodes.n2.details).toBe('Keep me');
    expect(m.nodes.n3).toBeUndefined();
  });
});
