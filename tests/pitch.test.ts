import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { homeTax, pricePerAcre, valueGap, growthRank, taxRows, miles, distances, metroRows, type Sale } from '../src/lib/figures/invest';
import { PITCH, parsePitch } from '../src/lib/site/pitch';
import { COMPARE, parseCompare } from '../src/lib/data/manual';

const sale = (price: number, acres: number, extra: Partial<Sale> = {}): Sale =>
  ({ date: '2024-01-01', price, total_acreage: acres, acreage_complete: true, uncertain: false, flags: [], ...extra });
const row = (k: string, v: number, p10: number) => ({ k, name: k, t: { latest_value: v, change_10y: { pct: p10 } } });

describe('homepage pitch', () => {
  it('loads the copy and rejects a bad CTA URL', () => {
    expect(PITCH.cta.url).toMatch(/^https:\/\//);
    const bad = fs.readFileSync('src/content/pitch.yaml', 'utf8').replace(/url: https:\S+/, 'url: http://example.com');
    expect(() => parsePitch(bad)).toThrow(/cta\.url/);
  });
  it('takes the median price per acre by size and skips unusable sales', () => {
    const b = pricePerAcre([sale(100000, 50), sale(300000, 50), sale(200000, 50), sale(1, 50, { uncertain: true }), sale(1, 50, { acreage_complete: false }), sale(90000, 1)]);
    expect(b.map((x) => [x.n, x.median])).toEqual([[1, 90000], [0, null], [3, 4000]]);
  });
  it('places the county among its neighbors', () => {
    const rows = [row('a', 500, 50), row('me', 400, 80), row('b', 300, 90)];
    const g = valueGap(rows, 'me')!;
    expect(g.higher.map((r) => r.k)).toEqual(['a']);
    expect(g.lower.map((r) => r.k)).toEqual(['b']);
    expect(growthRank(rows, 'me')).toEqual({ rank: 2, of: 3, pct: 80 });
    expect(valueGap(rows, 'zz')).toBeNull();
  });
});

describe('pitch phase 2: taxes, distances, metros', () => {
  it('loads compare.yaml and rejects a non-https source', () => {
    expect(COMPARE.tax.rates['51-113']).toBeGreaterThan(0);
    const bad = fs.readFileSync('data/manual/compare.yaml', 'utf8').replace('url: https://tax.', 'url: http://tax.');
    expect(() => parseCompare(bad)).toThrow(/tax\.source\.url/);
  });
  it('sorts tax rates lowest first and computes the bill on the typical value', () => {
    const t = taxRows({ a: 0.9, me: 0.5 }, [row('a', 500000, 0), row('me', 400000, 0)]);
    expect(t.map((x) => [x.k, x.bill])).toEqual([['me', 2000], ['a', 4500]]);
  });
  it('takes the newest county rate, the one before it and the bill on the example lot (#145)', () => {
    expect(homeTax({ rates: { 2026: 0.53, 2025: 0.51 }, example: 200000 }))
      .toEqual({ now: { year: 2026, rate: 0.53 }, before: { year: 2025, rate: 0.51 }, example: 200000, bill: 1060 });
    // The county's own rate for the comparison year must agree with the state's table.
    expect(COMPARE.home_tax.rates[COMPARE.tax.year]).toBe(COMPARE.tax.rates['51-113']);
  });
  it('measures straight-line miles', () => {
    expect(miles({ lat: 38.379354, lon: -78.258598 }, { lat: 38.037658, lon: -78.485381 })).toBe(27);
    expect(distances(COMPARE.distances)[0].miles).toBeLessThan(distances(COMPARE.distances).at(-1)!.miles);
  });
  it('orders metros by how much more they cost', () => {
    const m = metroRows({ series: { a: { available: true, region: 'A', trailing: { latest_value: 600, latest_month: '2026-10' } }, b: { available: false } } }, 400);
    expect(m).toEqual([{ name: 'A metro', value: 600, month: '2026-10', diff: 200 }]);
  });
});
