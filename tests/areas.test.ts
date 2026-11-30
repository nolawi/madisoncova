import { describe, expect, it } from 'vitest';
import { load } from '../src/lib/data';
import { bandMax, driveFigures, westFigures, zipSalesByArea } from '../src/lib/figures/areas';

// The focus-area snapshot (issue #76) is read through its schema, so a malformed refresh fails here first.
describe('published focus areas', () => {
  const areas = load('areas');
  it('validates and covers every parcel and sale', () => {
    expect(areas).not.toBeNull();
    const parcels = load('parcels')!;
    const sales = load('sales')!;
    expect(Object.keys(areas!.parcels)).toHaveLength(Object.keys(parcels.parcels).length);
    expect(Object.keys(areas!.sales).length + areas!.unplaced_sales.length).toBe(sales.transactions.length);
  });
  it('puts the town in town and keeps west-of-town parcels west of the center', () => {
    expect(areas!.communities['Madison']?.ar).toBe('town');
    const parcels = load('parcels')!.parcels;
    const lon0 = areas!.meta.center.lon;
    for (const [id, t] of Object.entries(areas!.parcels)) if (t.ar === 'west') expect(parcels[id]!.c![0]).toBeLessThan(lon0);
  });
  it('summary totals match the tags', () => {
    const total = Object.values(areas!.summary).reduce((n, a) => n + a.all.parcels, 0);
    expect(total).toBe(Object.keys(areas!.parcels).length);
    expect(areas!.summary.west.all.parcels).toBeGreaterThan(0);
  });
});

describe('west-of-town figures', () => {
  const snap = (over: Record<string, unknown> = {}) => ({
    meta: { bands: ['0-5', '5-10', '10+'], big_acres: 100 },
    sales: { a: { ar: 'west' as const }, b: { ar: 'other' as const } },
    communities: { Ruth: { ar: 'west' as const, mi: 6 }, Syria: { ar: 'west' as const, mi: 9 }, 'Old (historical)': { ar: 'west' as const, mi: 1 }, Leon: { ar: 'other' as const, mi: 7 } },
    summary: {
      town: { all: cell(1, 1, 0, 0), bands: {} }, east: { all: cell(0, 0, 0, 0), bands: {} }, other: { all: cell(0, 0, 0, 0), bands: {} },
      west: { all: cell(10, 1000, 2, 500), bands: { '0-5': cell(4, 250, 0, 0), '5-10': cell(6, 750, 2, 500), '10+': cell(0, 0, 0, 0) } },
    },
    ...over,
  });
  function cell(parcels: number, acres: number, p100: number, a100: number) { return { parcels, acres, parcels_100ac: p100, acres_100ac: a100, sales: 0 }; }
  it('computes shares, the farthest band and nearest-first communities', () => {
    const w = westFigures(snap(), [])!;
    expect(w).toMatchObject({ acres: 1000, farthest: '5-10', nearShare: 25, big: { parcels: 2, acres: 500, share: 50, min: 100 }, perAcre: null });
    expect(w.communities).toEqual(['Ruth', 'Syria']);
    expect(bandMax('5-10')).toBe(10);
    expect(bandMax('10+')).toBeNull();
  });
  it('shows price per acre only with enough sales', () => {
    const sale = (id: string, price: number) => ({ id, date: '2024-01-01', price, total_acreage: 50, acreage_complete: true, uncertain: false, flags: [] });
    const few = westFigures(snap(), [sale('a', 500_000)])!;
    expect(few.perAcre).toBeNull();
    const ids = Object.fromEntries(Array.from({ length: 5 }, (_, i) => [`w${i}`, { ar: 'west' as const }]));
    const many = westFigures(snap({ sales: ids }), Array.from({ length: 5 }, (_, i) => sale(`w${i}`, 500_000)))!;
    expect(many.perAcre).toEqual({ west: 10_000, westN: 5, rest: null, restN: 0 });
  });
});

describe('drive figures', () => {
  const drive = {
    meta: { bands: ['0-10', '10-15', '15-20', '20+'] },
    communities: { Ruth: { min: 7.6, mi: 4 }, Syria: { min: 15.2, mi: 9 }, Leon: { min: 9, mi: 8 } },
    summary: { town: {}, east: {}, other: {}, west: { '0-10': { parcels: 2, acres: 60 }, '10-15': { parcels: 1, acres: 15 }, '15-20': { parcels: 1, acres: 20 }, '20+': { parcels: 1, acres: 5 } } },
  };
  const areas = { communities: { Ruth: { ar: 'west' as const, mi: 5 }, Syria: { ar: 'west' as const, mi: 9 }, Leon: { ar: 'other' as const, mi: 7 } } };
  it('totals the land within 15 minutes and lists west-of-town communities nearest first', () => {
    const f = driveFigures(drive, areas);
    expect(f).toMatchObject({ within: 15, share: 75, acres: 75, total: 100 });
    expect(f.communities).toEqual([{ name: 'Ruth', minutes: 8, roadMiles: 4, miles: 5 }, { name: 'Syria', minutes: 15, roadMiles: 9, miles: 9 }]);
  });
  it('matches the published snapshot', () => {
    const f = driveFigures(load('drive')!, load('areas')!);
    expect(f.share).toBeGreaterThan(0);
    expect(f.communities.map((c) => c.name)).toContain('Criglersville');
  });
});

describe('22727 sales by area', () => {
  it('splits the published sales by area and hides medians from small samples', () => {
    const areas = load('areas')!;
    const sales = load('sales')!;
    const r = zipSalesByArea(areas, sales.transactions);
    expect(r.rows.map((x) => x.id)).toEqual(['west', 'town', 'east']);
    expect(r.rows.reduce((n, x) => n + x.count, 0)).toBe(r.zip.count);
    expect(r.rows[0].count).toBe(areas.summary.west.all.sales);
    for (const x of [...r.rows, r.zip]) {
      if (x.count < r.minSales) expect(x.median).toBeNull();
      for (const b of [x.small, x.mid, x.big]) if (b.n < r.minSales) expect(b.median).toBeNull();
    }
  });
});
