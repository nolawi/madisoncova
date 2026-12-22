import { describe, expect, it } from 'vitest';
import { change, decennialRows } from '../src/lib/figures/history';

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
});
