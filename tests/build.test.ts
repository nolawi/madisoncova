import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { permitSummary } from '../src/lib/figures/build';
import { buildBlock } from '../src/lib/pages/home';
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
