import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cleanYears, compareCost, costOutliers, deflator, realPooledCost, costPoints, costTrend, newerShare, paceWords, permitSummary, recentPace, yearSpan } from '../src/lib/figures/build';
import { buildBlock } from '../src/lib/pages/home/build';
import { BUILD, parseBuild } from '../src/lib/site/build';
import { allPlaces } from '../src/lib/site/places';

const text = fs.readFileSync('src/content/build.yaml', 'utf8');

describe('what gets built here', () => {
  it('sums permits from a year on, with the low, high and cost per home', () => {
    const s = permitSummary([
      { year: 2017, units_total: 99, value_total: 1 },
      { year: 2019, units_total: 40, value_total: 12_000_000 },
      { year: 2018, units_total: 60, value_total: 12_000_000 },
      { year: 2020, units_total: 50 },
    ], 2018)!;
    expect([s.first, s.last, s.units, s.avg]).toEqual([2018, 2020, 150, 50]);
    expect([s.low, s.high]).toEqual([{ year: 2019, units: 40 }, { year: 2018, units: 60 }]);
    expect([s.costFirst, s.costLast]).toEqual([200_000, null]);
    expect(permitSummary([], 2018)).toBeNull();
  });
  it('accepts only Zillow property pages and known statuses', () => {
    expect(BUILD.examples.length).toBeGreaterThan(0);
    expect(() => parseBuild(text.replace(/zillow: https:\S+/, 'zillow: https://photos.zillowstatic.com/x.jpg'))).toThrow(/zillow/);
    expect(() => parseBuild(text.replace('status: sold', 'status: rumored'))).toThrow(/status/);
  });
  it('builds cards with a price per acre and links each named place', () => {
    const b = buildBlock(allPlaces(), '/');
    expect(b.examples.map((e) => e.zillow)).toEqual(BUILD.examples.map((e) => e.zillow));
    const fort = b.examples.find((e) => e.address.includes('Fort Valley'))!;
    expect([fort.price, fort.when, fort.perAcre]).toEqual(['Sold for $2,850,000', 'Sold June 2025', '$14,800 per acre, house included']);
    expect(b.examples.find((e) => e.place)?.place?.href).toBe('/places/#bald-top-brewing');
    expect(b.stats[0]?.label).toMatch(/^new homes permitted, 2018 to \d{4}$/);
    expect(b.stats[1]?.label).toMatch(/ZIP 22727/);
    expect(b.homes?.title).toMatch(/^\d+ new homes a year in \d{4}–\d{4}, .+ the \d{4}–\d{4} low$/);
    expect(b.homes?.points[0].x).toBeGreaterThanOrEqual(2000);
    expect(b.official.every((s) => s.url.startsWith('https://'))).toBe(true);
  });
  it('fails on an unknown place id', () => {
    expect(() => buildBlock([], '/')).toThrow(/unknown place mcva-bald-top-brewing/);
  });
});

describe('estates as evidence (#81)', () => {
  it('places each estate by its parcel, west of town first, with a parcel map link', () => {
    const ex = buildBlock(allPlaces(), '/').examples;
    const firstNonWest = ex.findIndex((e) => !e.west);
    if (firstNonWest >= 0) expect(ex.slice(firstNonWest).every((e) => !e.west)).toBe(true);
    for (const e of ex) {
      expect(e.parcelHref).toMatch(/^\/parcels\/\?q=/);
      expect(e.where).toMatch(/min to town \(estimated drive\)/);
    }
    expect(ex.filter((e) => e.west).length).toBeGreaterThanOrEqual(2);
  });
});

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
  it('compares the latest five years with the slowest five before them', () => {
    const ys = [10, 9, 8, 2, 2, 2, 2, 2, 5, 4, 4, 4, 4].map((u, i) => ({ year: 2000 + i, units_total: u }));
    const p = recentPace(ys)!;
    expect(p.recent).toEqual({ from: 2008, to: 2012, avg: 4.2 });
    expect(p.low).toEqual({ from: 2003, to: 2007, avg: 2 });
    expect(p.ratio).toBeCloseTo(2.1);
    expect(recentPace(ys.slice(0, 9))).toBeNull();
    expect([paceWords(2.06), paceWords(2.9), paceWords(1.52), paceWords(0.8)]).toEqual(['about double', 'about triple', '52% above', '20% below']);
  });
  it('shares homes built since 2000 from ACS year built (#99)', () => {
    const s = newerShare({ B25034_001: { e: 2501, m: 233 }, B25034_002: { e: 22, m: 33 }, B25034_003: { e: 191, m: 101 }, B25034_004: { e: 463, m: 152 } })!;
    expect([s.newer, s.pct, s.moe]).toEqual([676, 27, 185]);
    expect(newerShare({ B25034_001: { e: 10 } })).toBeNull();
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
    }, '51')!;
    expect([c.from, c.to]).toEqual([2023, 2025]);
    expect(c.rows.map((r) => [r.name, r.cost, r.years])).toEqual([['Madison', 300, 3], ['Virginia', 200, 2], ['Greene', 100, 2]]);
    expect(c.rows.find((r) => r.k === '51')?.reportedPct).toBe(75);
  });
});
