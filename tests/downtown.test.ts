import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { nearTownPerAcre } from '../src/lib/figures/areas';
import { downtownBlock } from '../src/lib/pages/home/downtown';
import { DOWNTOWN, parseDowntown } from '../src/lib/site/downtown';

describe('downtown Madison is changing (#79)', () => {
  it('shows each auction parcel with its mapped acres, its listing and a parcel link', () => {
    const b = downtownBlock('/', [{ name: 'Banco', minutes: 7 }, { name: 'Graves Mill', minutes: 19 }]);
    expect(b.rows.map((r) => r.parcel)).toEqual(DOWNTOWN.parcels.map((p) => p.parcel));
    for (const r of b.rows) {
      expect(r.acres).toMatch(/acres$/);
      expect(r.source.url).toMatch(/^https:\/\//);
      expect(r.href).toBe(`/parcels/?q=${r.parcel}`);
    }
    expect(b.near).toMatch(/7 to 19 minutes/);
    expect(b.market.source.url).toBe('https://madisonmarket.co/');
    expect(b.land).toBeNull();
  });
  it('shows price per acre near town by drive-time band and side, hiding thin medians', () => {
    const sale = (id: string, price: number, acres: number) => ({ id, date: '2024-01-01', price, total_acreage: acres, acreage_complete: true, uncertain: false, flags: [] });
    const txs = [
      ...[1, 2, 3, 4, 5].map((i) => sale(`w${i}`, 200_000, 2)),
      ...[1, 2, 3, 4, 5].map((i) => sale(`e${i}`, 300_000, 2)),
      sale('x1', 1_000_000, 10),
      sale('o1', 50_000, 1),
    ];
    const tags: Record<string, { ar: 'west' | 'east' | 'town' | 'other'; p: string }> = {
      ...Object.fromEntries([1, 2, 3, 4, 5].map((i) => [`w${i}`, { ar: 'west' as const, p: 'far' }])),
      ...Object.fromEntries([1, 2, 3, 4, 5].map((i) => [`e${i}`, { ar: 'east' as const, p: 'near' }])),
      x1: { ar: 'east', p: 'near' }, o1: { ar: 'other', p: 'near' },
    };
    const f = nearTownPerAcre({ sales: tags }, txs, {
      meta: { bands: ['0-10', '10-15', '15+'] }, parcels: { near: { min: 5 }, far: { min: 12 } },
    });
    expect(f.bands.map((r) => r.label)).toEqual(['Under 10 minutes', '10 to under 15 minutes', '15 minutes or more']);
    expect(f.bands[0].small).toEqual({ median: 150_000, n: 5 });
    expect(f.bands[0].mid).toEqual({ median: null, n: 1 });
    expect(f.sides.map((r) => [r.label, r.small.median])).toEqual([['Toward the Blue Ridge', 100_000], ['Rest of 22727', 150_000]]);
    const b = downtownBlock('/', [], f, 'Jan 2022 to Dec 2024');
    expect(b.land?.rows).toHaveLength(5);
    expect(b.land?.rows[0].small.value).toBe('$150,000');
  });
  it('rejects a malformed tax map ID', () => {
    const text = fs.readFileSync('src/content/downtown.yaml', 'utf8');
    expect(() => parseDowntown(text.replace('parcel: 39A-16', 'parcel: downtown'))).toThrow(/parcels\.0\.parcel/);
  });
});
