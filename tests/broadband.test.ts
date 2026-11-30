import { describe, expect, it } from 'vitest';
import { load } from '../src/lib/data';
import { broadbandRows } from '../src/lib/figures/broadband';
import { CHECKLIST } from '../src/lib/site/checklist';

describe('broadband', () => {
  const d = load('broadband');
  it('has Madison, its neighbors and Virginia in every period', () => {
    expect(d).not.toBeNull();
    for (const p of d!.periods) expect(Object.keys(p.geos)).toEqual(expect.arrayContaining(['51113', '51', '51047', '51157']));
  });
  it('compares the first and latest periods as percentages, highest first', () => {
    const b = broadbandRows(d)!;
    expect(b.focus?.name).toBe('Madison');
    expect(b.stateRow?.name).toBe('Virginia');
    for (let i = 1; i < b.rows.length; i++) expect(b.rows[i - 1]!.last!).toBeGreaterThanOrEqual(b.rows[i]!.last!);
    expect(b.focus!.last!).toBeGreaterThan(50);
    expect(b.focus!.last!).toBeLessThanOrEqual(100);
    expect(b.focus!.change).toBeCloseTo(b.focus!.last! - b.focus!.first!, 1);
  });
  it('returns null without data', () => expect(broadbandRows(null)).toBeNull());
});

describe("buyer's checklist", () => {
  it('points every item at a registered https source', () => {
    expect(CHECKLIST.items.length).toBeGreaterThanOrEqual(5);
    for (const i of CHECKLIST.items) expect(i.source.url).toMatch(/^https:\/\//);
  });
});
