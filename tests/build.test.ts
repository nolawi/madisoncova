import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildBlock } from '../src/lib/pages/home/build';
import { BUILD, parseBuild } from '../src/lib/site/build';
import { allPlaces } from '../src/lib/site/places';

const text = fs.readFileSync('src/content/build.yaml', 'utf8');

describe('what gets built here', () => {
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
