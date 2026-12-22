// The counties next door on the market, growth and home pages (src/lib/figures/region.ts, src/lib/pages/region.ts).
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { load, regionCounties } from '../src/lib/data';
import { housePace, populationGrowth, soldByYear } from '../src/lib/figures/region';
import { builtNearby, growthNearby, marketNearby } from '../src/lib/pages/region';
import { parseGrowthNearby } from '../src/lib/site/growth-nearby';

describe('region figures', () => {
  it('totals sales by year, newest first, with a median only from enough sales', () => {
    const s = soldByYear([{ month: '2024-12', sold: 5, median: 1 }, { month: '2025-01', sold: 12, median: 300 }, { month: '2025-02', sold: 9, median: 900 }], 2);
    expect(s.years).toEqual([{ year: '2025', sold: 21 }, { year: '2024', sold: 5 }]);
    expect(s.median).toEqual({ month: '2025-01', sold: 12, value: 300 });
    expect(soldByYear([{ month: '2025-01', sold: 9, median: 1 }]).median).toBeNull();
  });
  it('measures population growth from the 2020 base', () => {
    expect(populationGrowth({ base: 1000, points: [{ year: 2020, population: 1001 }, { year: 2025, population: 1069 }] })).toEqual({ from: 1000, to: 1069, year: 2025, diff: 69, pct: 6.9 });
  });
  it('averages houses over full runs only and counts imputed years', () => {
    const ys = [[2023, 10, 0], [2024, 20, 20], [2025, 30, 30]].map(([year, units_1, reported_1]) => ({ year: year!, units_1: units_1!, reported_1: reported_1! }));
    expect(housePace(ys, 3)).toEqual({ from: 2023, to: 2025, avg: 20, imputed: 1 });
    expect(housePace(ys, 2, 2024)).toEqual({ from: 2023, to: 2024, avg: 15, imputed: 1 });
    expect(housePace(ys, 3, 2024)).toBeNull();
  });
});

describe('pages', () => {
  const n = regionCounties().length;
  it('sets every county in the region side by side, Madison first', () => {
    const m = marketNearby(), g = growthNearby()!;
    for (const rows of [m.sold!.rows, g.rows]) {
      expect(rows).toHaveLength(n);
      expect(rows.map((r) => r.home)).toEqual([true, ...Array(n - 1).fill(false)]);
    }
    expect(m.census).toHaveLength(n);
    expect(m.values!.rows.map((r) => r.place)).toEqual(expect.arrayContaining(['Madison', 'Sperryville', 'Stanardsville', 'Dyke']));
    const latest = m.sold!.years[0]!;
    const greene = load('closed_sales')!.neighbors['51079']!.months.filter((x) => x.month.startsWith(latest)).reduce((s, x) => s + x.sold, 0);
    expect(m.sold!.rows.find((r) => r.name === 'Greene County')!.counts[0]).toBe(String(greene));
    expect(g.chart.series).toHaveLength(n);
  });
  it('gives the homepage one tile per county next door, linking to the growth page', () => {
    const tiles = builtNearby('/');
    expect(tiles).toHaveLength(n - 1);
    expect(tiles.map((t) => t.label).join()).toMatch(/Stanardsville and Dyke.*Sperryville/);
    for (const t of tiles) expect(t.href).toBe('/growth/#region-h');
  });
  it('rejects an unknown project status', () => {
    const text = fs.readFileSync('src/content/growth-nearby.yaml', 'utf8');
    expect(() => parseGrowthNearby(text.replace('status: in-progress', 'status: rumored'))).toThrow(/status/);
  });
});
