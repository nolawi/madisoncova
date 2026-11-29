import { describe, expect, it } from 'vitest';
import { byDecade, change, decennialRows } from '../src/lib/figures/history';

describe('history helpers', () => {
  const counts = {
    '2020': { P1_001: 13837, P1_004: 1065, P2_006: 1056 },
    '2010': { P1_001: 13308, P1_004: 1302, P2_006: 1292 },
  };
  it('sorts years and computes shares to one decimal', () => {
    const rows = decennialRows(counts);
    expect(rows.map((r) => r.year)).toEqual(['2010', '2020']);
    expect(rows[0]!.pct).toBe(9.8);
    expect(rows[1]!.pct).toBe(7.7);
    expect(rows[1]!.pctNH).toBe(7.6);
  });
  it('computes change between first and last census', () => {
    expect(change(decennialRows(counts), 'black')).toEqual({ diff: -237, pct: -18.2 });
    expect(change(decennialRows({ '2020': counts['2020'] }), 'black')).toBeNull();
  });
  it('groups permits by decade and counts imputed years', () => {
    const d = byDecade([
      { year: 2009, units_total: 50, units_1: 50, imputed: false },
      { year: 2010, units_total: 40, units_1: 40, imputed: true },
      { year: 2011, units_total: 60, units_1: 58, imputed: false },
    ]);
    expect(d).toEqual([
      { decade: '2000s', years: 1, units: 50, avg: 50, imputed: 0 },
      { decade: '2010s', years: 2, units: 100, avg: 50, imputed: 1 },
    ]);
  });
});
