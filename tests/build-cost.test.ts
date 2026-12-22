import { describe, expect, it } from 'vitest';
import { cleanYears, compareCost, costOutliers, costPoints, costTrend, deflator, realPooledCost, STATE, yearSpan } from '../src/lib/figures/build-cost';

describe('construction cost per new home (#97, #98)', () => {
  // Shaped like the Madison series: 2011 and 2012 booked in the wrong year, 2017 and 2019 imputed (repeat a figure).
  const ys = [
    [2009, 42, 6_976_765], [2010, 27, 5_580_000], [2011, 31, 507_500], [2012, 28, 20_588_500], [2013, 31, 7_137_100],
    [2014, 31, 7_410_000], [2015, 41, 10_274_713], [2016, 44, 12_615_719], [2017, 49, 14_049_323, true], [2018, 60, 13_704_419],
    [2019, 61, 13_932_826, true], [2023, 53, 20_971_053], [2024, 67, 22_337_367], [2025, 48, 22_152_686],
  ].map(([year, units_total, value_total, imputed]) => ({ year: year as number, units_total: units_total as number, value_total: value_total as number, imputed: !!imputed }));

  it('finds values booked in the wrong year and never charts them', () => {
    expect([...costOutliers(ys)]).toEqual([2011, 2012]);
    const pts = costPoints(ys);
    expect(pts.find((p) => p.x === 2011)).toMatchObject({ v: null, note: expect.stringMatching(/wrong year/) });
    expect(pts.find((p) => p.x === 2017)?.flag).toBe('imputed');
    expect(pts.find((p) => p.x === 2025)?.v).toBe(461_514);
  });
  it('pools the latest three reported years against the three ending 2018, skipping imputed years', () => {
    expect(cleanYears(ys).map((y) => y.year)).not.toContain(2017);
    const t = costTrend(ys, 3, 2018)!;
    expect([t.recent.from, t.recent.to, t.recent.units, Math.round(t.recent.cost)]).toEqual([2023, 2025, 168, 389_649]);
    expect(t.base?.years).toEqual([2015, 2016, 2018]);
    expect(yearSpan(t.base!)).toBe('2015–2018 except 2017');
    expect(t.change).toBe(54);
    expect(t.latest).toEqual({ year: 2025, cost: 22_152_686 / 48, units: 48, imputed: false });
  });
});

describe('cost in today\'s building costs and against neighbors (#98)', () => {
  it('restates each year with the price index before pooling', () => {
    const d = deflator([{ year: 2020, fisher: 100 }, { year: 2025, fisher: 150 }]);
    expect(d.year).toBe(2025);
    expect(d.adjust(200, 2020)).toBe(300);
    expect(d.adjust(200, 2019)).toBeNull();
    expect(realPooledCost([{ year: 2020, units_total: 2, value_total: 400 }, { year: 2025, units_total: 1, value_total: 300 }], d)).toBe(300);
  });
  it('pools the latest three years per place, skipping a county\'s imputed years but not the state\'s', () => {
    const y = (year: number, units_1: number, value_1: number, reported_1 = units_1) => ({ year, units_1, value_1, reported_1 });
    const c = compareCost({
      '51113': { name: 'Madison', years: [y(2022, 9, 9), y(2023, 1, 300), y(2024, 2, 600), y(2025, 1, 300)] },
      '51079': { name: 'Greene', years: [y(2023, 1, 100), y(2024, 4, 9999, 0), y(2025, 1, 100)] },
      '51': { name: 'Virginia', years: [y(2023, 10, 2000, 5), y(2025, 10, 2000, 10)] },
    })!;
    expect([c.from, c.to]).toEqual([2023, 2025]);
    expect(c.rows.map((r) => [r.name, r.cost, r.years])).toEqual([['Madison', 300, 3], ['Virginia', 200, 2], ['Greene', 100, 2]]);
    expect(c.rows.find((r) => r.k === STATE)?.reportedPct).toBe(75);
  });
});
