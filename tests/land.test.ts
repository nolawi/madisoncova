import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { landBySize } from '../src/lib/figures/land';
import { landBlock, roomToBuild } from '../src/lib/pages/land';
import { parseLand } from '../src/lib/site/land';

const areas = JSON.parse(fs.readFileSync('data/published/areas.json', 'utf8'));
const parcels = JSON.parse(fs.readFileSync('data/published/parcels.json', 'utf8')).parcels;
const sales = JSON.parse(fs.readFileSync('data/published/sales.json', 'utf8')).transactions;

describe('land by tract size', () => {
  it('splits a small example by size and counts sales of each size in the area', () => {
    const tags = {
      parcels: { a: { ar: 'west' as const }, b: { ar: 'west' as const }, c: { ar: 'west' as const }, d: { ar: 'east' as const } },
      sales: { s1: { ar: 'west' as const }, s2: { ar: 'west' as const }, s3: { ar: 'east' as const } },
    };
    const acres = { a: { a: 2 }, b: { a: 30 }, c: { a: 168 }, d: { a: 500 } };
    const out = landBySize({ area: 'west', tags, acres, sales: [
      { id: 's1', total_acreage: 40, year: 2023 }, { id: 's2', total_acreage: 1, year: 2024 }, { id: 's3', total_acreage: 500, year: 2024 },
    ] })!;
    expect(out.parcels).toBe(3);
    expect(out.acres).toBe(200);
    expect(out.bands.map((b) => b.parcels)).toEqual([1, 0, 0, 1, 1]);
    expect(out.bands.map((b) => b.share)).toEqual([1, 0, 0, 15, 84]);
    expect(out.bands.map((b) => b.sales)).toEqual([1, 0, 0, 1, 0]);
    expect(out.large).toEqual({ min: 25, parcels: 2, acres: 198, share: 99, sales: 1 });
    expect(out.huge).toEqual({ min: 100, parcels: 1, acres: 168, share: 84 });
    expect(out.years).toEqual([2023, 2024]);
  });
  it('returns null for an area with no parcels', () => {
    expect(landBySize({ area: 'town', tags: { parcels: {}, sales: {} }, acres: {}, sales: [] })).toBeNull();
  });
  it('matches the published west-of-town summary', () => {
    const out = landBySize({ area: 'west', tags: areas, acres: parcels, sales })!;
    expect(out.parcels).toBe(areas.summary.west.all.parcels);
    expect(Math.abs(out.acres - areas.summary.west.all.acres)).toBeLessThanOrEqual(1);
    const hundred = out.bands.find((b) => b.min === 100)!;
    expect(hundred.parcels).toBe(areas.summary.west.all.parcels_100ac);
  });
});

describe('room to build block', () => {
  it('leads with the large-tract figures and keeps the coverage caveat', () => {
    const d = roomToBuild('/')!;
    expect(d.lead).toMatch(/tracts of 25 acres or more hold [\d,]+ acres, \d+% of the land there/);
    expect(d.rows).toHaveLength(5);
    expect(d.caveat).toMatch(/subset/);
  });
});

describe('land west of town on the homepage', () => {
  it('leads with three sourced figures and the full tract-size table', () => {
    const d = landBlock('/')!;
    expect(d.heading).toBe('Land toward the Blue Ridge');
    expect(d.figures).toHaveLength(3);
    expect(d.figures[0].figure).toMatch(/^[\d,]+$/);
    expect(d.figures[1].figure).toMatch(/^\d+%$/);
    expect(d.figures[1].detail).toMatch(/tracts of 100 acres or more/);
    expect(d.figures[2].figure).toMatch(/^\$[\d,]+$/);
    expect(d.figures[2].label).toMatch(/: only \d+ sales, buildings included$/);
    expect(d.rows.map((r) => r.label)).toEqual(['Under 5 acres', '5 to 10 acres', '10 to 25 acres', '25 to 100 acres', '100 acres or more']);
    expect(d.rows.reduce((s, r) => s + Number(r.parcels.replace(/,/g, '')), 0)).toBe(Number(d.total.parcels.replace(/,/g, '')));
    expect(d.caveat).toMatch(/subset/);
    expect(d.official.map((s) => s.url)).toEqual(expect.arrayContaining([expect.stringMatching(/webgis/), expect.stringMatching(/vgin/)]));
  });
  it('rejects broken copy', () => {
    const text = fs.readFileSync('src/content/land.yaml', 'utf8');
    expect(() => parseLand(text.replace('checked: 2026-12-03', 'checked: soon'))).toThrow(/checked/);
    expect(() => parseLand(text.replace('sources: [gis, vgin, salesData]', 'sources: ["not a key"]'))).toThrow(/sources/);
  });
});
