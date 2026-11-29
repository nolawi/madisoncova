import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { compareRows, rankSummary, EXCLUDED_FROM_COMPARE } from '../src/lib/figures/compare';

const s = (region: string, p10: number, p5: number, p1: number, v: number) => ({ region, trailing: { latest_value: v, latest_month: '2026-10', change_10y: { pct: p10 }, change_5y: { pct: p5 }, change_1y: { pct: p1 } } });
const market = { series: { a: s('A County', 82.4, 26.5, 4.2, 400), b: s('B County', 80, 20, 5, 500), c: s('C County', 90, 30, 1, 300) } };

describe('regional comparison', () => {
  it('excludes counties and sorts by value', () => {
    expect(compareRows(market, ['c']).map((r) => r.k)).toEqual(['b', 'a']);
  });
  it('states ranks factually', () => {
    expect(rankSummary(compareRows(market, ['c']), 'a')).toBe("Of these 2 counties, A County's typical home value rose the most over 10 years (+82.4%) and 5 years (+26.5%), and the second most over the past year (+4.2%).");
  });
  it('mentions ties', () => {
    const m = { series: { a: s('A County', 10, 5, 1, 1), b: s('B County', 10, 4, 0, 2) } };
    expect(rankSummary(compareRows(m), 'a')).toContain('10 years (+10%, tied with B)');
  });
  it('page county is excluded from the published comparison', () => {
    const m = JSON.parse(fs.readFileSync('data/published/market_county.json', 'utf8'));
    expect(EXCLUDED_FROM_COMPARE).toContain('51-139');
    expect(compareRows(m, EXCLUDED_FROM_COMPARE).some((r) => r.name === 'Page County')).toBe(false);
  });
});
