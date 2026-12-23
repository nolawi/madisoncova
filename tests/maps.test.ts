import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { areaOf, bbox } from '../src/lib/figures/areas';
import { DEFAULT_FILTERS, matches, parseFilters, serializeFilters } from '../src/lib/figures/sales';
import { mapFocus } from '../src/lib/pages/maps';
import { mapData } from '../src/lib/pages/places';
import { salesData, salesMapData } from '../src/lib/pages/sales';
import { allPlaces, LAYERS } from '../src/lib/site/places';

const areas = JSON.parse(fs.readFileSync('data/published/areas.json', 'utf8'));

describe('maps open on ZIP 22727 (#143)', () => {
  const square = { type: 'Polygon' as const, coordinates: [[[0, 0], [4, 0], [4, 4], [0, 4], [0, 0]]] as [number, number][][] };
  const town = { type: 'Polygon' as const, coordinates: [[[1.5, 1.5], [2.5, 1.5], [2.5, 2.5], [1.5, 2.5], [1.5, 1.5]]] as [number, number][][] };
  it('frames and places points by the same rule as the pipeline', () => {
    expect(bbox(square)).toEqual([0, 0, 4, 4]);
    const o = { zip: square, town, centerLon: 2 };
    expect(areaOf(o, 2, 2)).toBe('town');
    expect(areaOf(o, 1, 3)).toBe('west');
    expect(areaOf(o, 3, 3)).toBe('east');
    expect(areaOf(o, 5, 1)).toBe('other');
  });
  it('builds the frame from the ZIP outline, around the town and inside the county', () => {
    const f = mapFocus()!;
    const [w, s, e, n] = f.bounds;
    const { lat, lon } = areas.meta.center;
    expect(w < lon && lon < e && s < lat && lat < n).toBe(true);
    expect(w).toBeGreaterThan(-78.6);
    expect(e).toBeLessThan(-78.0);
    expect(f.areaOf(lon, lat)).toBe('town');
    expect(f.legend).toMatch(/Centered on ZIP 22727/);
  });
  it('agrees with the pipeline on the communities it tagged', () => {
    const f = mapFocus()!;
    const comm = JSON.parse(fs.readFileSync('data/published/communities.json', 'utf8')).communities as { name: string; lon: number; lat: number }[];
    const tagged = comm.filter((c) => areas.communities[c.name]);
    const same = tagged.filter((c) => f.areaOf(c.lon, c.lat) === areas.communities[c.name].ar).length;
    expect(tagged.length).toBeGreaterThan(10);
    expect(same / tagged.length).toBeGreaterThan(0.95);
  });
  it('colors sold parcels by area and counts each sale once in the legend', () => {
    const m = salesMapData();
    expect(m.focus!.areas.map((a) => a.id)).toEqual(['west', 'zip', 'other']);
    for (const f of m.geo!.features) expect(['town', 'west', 'east', 'other']).toContain(f.properties.ar);
    const sales = new Set(m.geo!.features.map((f) => f.properties.tx));
    expect(m.focus!.areas.reduce((s, a) => s + a.n, 0)).toBe(sales.size);
  });
  it('filters the sales table by area, from and back to the URL', () => {
    const d = salesData('/');
    const west = parseFilters(new URLSearchParams('area=west'));
    expect(west.area).toBe('west');
    expect(serializeFilters(west)).toBe('area=west');
    expect(parseFilters(new URLSearchParams('area=mars')).area).toBe('');
    const nWest = d.tagged.filter((t) => matches(t as never, west)).length;
    const nZip = d.tagged.filter((t) => matches(t as never, { ...DEFAULT_FILTERS, area: 'zip' })).length;
    expect(nWest).toBe(Object.values(areas.sales as Record<string, { ar: string }>).filter((t) => t.ar === 'west').length);
    expect(nZip).toBeGreaterThan(nWest);
    expect(d.tagged.filter((t) => matches(t as never, DEFAULT_FILTERS)).length).toBe(d.tagged.length);
  });
});

describe('place icons on /map/', () => {
  it('puts every winery and brewery at its own spot, so none hides another', () => {
    const wine = mapData(allPlaces(), '/', 'https://example.org/').geo.features.filter((f) => f.properties.layer === 'wine');
    expect(wine.length).toBe(allPlaces().filter((p) => ['winery', 'vineyard', 'brewery'].includes(p.type)).length);
    expect(new Set(wine.map((f) => f.geometry.coordinates.join())).size).toBe(wine.length);
    expect(wine.every((f) => f.properties.precision === 'exact')).toBe(true);
  });
  it('has an icon file and a legend rule for every layer', () => {
    const css = fs.readFileSync('src/styles/maps.css', 'utf8');
    for (const id of [...LAYERS.map((l) => l.id), 'land', 'brewery']) {
      expect(fs.readFileSync(`src/scripts/icons/${id}.svg`, 'utf8')).toMatch(/ d="[^"]+"/);
      expect(css).toContain(`.swatch.i-${id} {`);
    }
  });
});
