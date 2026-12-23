// New-home counts (src/lib/figures/permits.ts) and the permits page loader (src/lib/pages/permits.ts).
import { describe, expect, it } from 'vitest';
import { load } from '../src/lib/data';
import { byDecade, housePace, paceWords, permitSummary, recentPace } from '../src/lib/figures/permits';
import { costByCountyChart, housesByCountyChart, permitsData } from '../src/lib/pages/permits';

describe('permit figures', () => {
  it('sums permits from a year on, with the low and high', () => {
    const s = permitSummary([
      { year: 2017, units_total: 99, value_total: 1 },
      { year: 2019, units_total: 40, value_total: 12_000_000 },
      { year: 2018, units_total: 60, value_total: 12_000_000 },
      { year: 2020, units_total: 50 },
    ], 2018)!;
    expect([s.first, s.last, s.units, s.avg]).toEqual([2018, 2020, 150, 50]);
    expect([s.low, s.high]).toEqual([{ year: 2019, units: 40 }, { year: 2018, units: 60 }]);
    expect(permitSummary([], 2018)).toBeNull();
  });
  it('compares the latest five years with the slowest five before them', () => {
    const ys = [10, 9, 8, 2, 2, 2, 2, 2, 5, 4, 4, 4, 4].map((u, i) => ({ year: 2000 + i, units_total: u }));
    const p = recentPace(ys)!;
    expect(p.recent).toEqual({ from: 2008, to: 2012, avg: 4.2 });
    expect(p.low).toEqual({ from: 2003, to: 2007, avg: 2 });
    expect(p.ratio).toBeCloseTo(2.1);
    expect(recentPace(ys.slice(0, 9))).toBeNull();
    expect([paceWords(2.06), paceWords(2.9), paceWords(1.52), paceWords(0.8)]).toEqual(['about double', 'about triple', '52% above', '20% below']);
  });
  it('groups permits by decade and counts imputed years', () => {
    const d = byDecade([
      { year: 2009, units_total: 50, imputed: false },
      { year: 2010, units_total: 40, imputed: true },
      { year: 2011, units_total: 60, imputed: false },
    ]);
    expect(d).toEqual([
      { decade: '2000s', years: 1, units: 50, avg: 50, imputed: 0 },
      { decade: '2010s', years: 2, units: 100, avg: 50, imputed: 1 },
    ]);
  });
  it('averages houses over full runs only and counts imputed years', () => {
    const ys = [[2023, 10, 0], [2024, 20, 20], [2025, 30, 30]].map(([year, units_1, reported_1]) => ({ year: year!, units_1: units_1!, reported_1: reported_1! }));
    expect(housePace(ys, 3)).toEqual({ from: 2023, to: 2025, avg: 20, imputed: 1 });
    expect(housePace(ys, 2, 2024)).toEqual({ from: 2023, to: 2024, avg: 15, imputed: 1 });
    expect(housePace(ys, 3, 2024)).toBeNull();
  });
});

describe('permits page', () => {
  it('summarizes building permits', () => {
    const d = permitsData()!;
    const years = load('permits')!.years;
    expect(d.total).toBe(years.reduce((s, y) => s + y.units_total, 0).toLocaleString('en-US'));
    expect(d.chart.points).toHaveLength(years.length);
    expect(d.real?.lead).toMatch(/building costs/);
    expect(d.compare?.rows.find((r) => r.highlight)?.label).toBe('Madison');
    expect(d.compare?.lead).toMatch(/Virginia average/);
    expect(d.chart.points.filter((p) => p.flag === 'imputed').length).toBe(years.filter((y) => y.imputed).length);
    expect(d.peak.units_total).toBe(Math.max(...years.map((y) => y.units_total)));
  });
  it('sets five counties side by side, Madison first, with the same months of last year', () => {
    const { houses, table } = permitsData()!, permits = load('permits')!;
    expect(houses!.series.map((s) => s.name).sort()).toEqual(['Culpeper', 'Greene', 'Madison', 'Orange', 'Rappahannock']);
    expect(houses!.series[0]).toMatchObject({ name: 'Madison', highlight: true });
    expect(table!.rows).toHaveLength(5);
    expect(table!.years.at(-1)).toBe(permits.years.at(-1)!.year);
    if (permits.ytd) {
      expect(permits.ytd.year).toBe(table!.years.at(-1)! + 1);
      expect(table!.rows[0]!.now.replace('*', '')).toBe(String(permits.ytd.counties['51113']!.units_1));
      expect(table!.ytd!.before).toMatch(new RegExp(`${permits.ytd.year - 1}$`));
    }
  });
  it('draws one line per county, the home county highlighted and filled-in years flagged', () => {
    const y = (year: number, units_1: number, reported_1 = units_1) => ({ year, units_1, reported_1 });
    const c = housesByCountyChart([
      { short: 'Madison', name: 'Madison County', home: true, years: [y(2024, 67), y(2025, 48)] },
      { short: 'Orange', name: 'Orange County', home: false, years: [y(2024, 410), y(2025, 339, 300)] },
    ]);
    expect(c.series.map((s) => [s.name, s.highlight])).toEqual([['Madison', true], ['Orange', false]]);
    expect(c.series[1]!.points).toEqual([{ x: 2024, v: 410, flag: undefined }, { x: 2025, v: 339, flag: 'imputed' }]);
    expect(c.label).toMatch(/Madison County and Orange County, 2024 to 2025/);
  });
  it('charts cost per house by county, leaving misbooked years as gaps and naming them', () => {
    const y = (year: number, cost: number, reported_1 = 10) => ({ year, units_1: 10, value_1: cost * 10, reported_1 });
    const c = costByCountyChart([
      { short: 'Madison', name: 'Madison County', home: true, years: [y(2021, 200_000), y(2022, 210_000, 0), y(2023, 220_000)] },
      { short: 'Greene', name: 'Greene County', home: false, years: [y(2021, 200_000), y(2022, 20_000), y(2023, 220_000)] },
    ]);
    expect(c.series[0]!.points.map((p) => [p.v, p.flag])).toEqual([[200_000, undefined], [210_000, 'imputed'], [220_000, undefined]]);
    expect(c.series[1]!.points.map((p) => p.v)).toEqual([200_000, null, 220_000]);
    expect(c.leftOut).toBe('Greene 2022');
    expect(permitsData()!.houseCosts!.series.map((s) => s.name)).toEqual(permitsData()!.houses!.series.map((s) => s.name));
  });
});
