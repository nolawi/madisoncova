import { describe, expect, it } from 'vitest';
import { load } from '../src/lib/data';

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
