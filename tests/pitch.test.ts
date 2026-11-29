import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PITCH, parsePitch, pricePerAcre, valueGap, growthRank, usdRound, type Sale } from '../src/lib/pitch';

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
  it('rounds dollars to the nearest hundred', () => {
    expect(usdRound(17166)).toBe('$17,200');
  });
});
