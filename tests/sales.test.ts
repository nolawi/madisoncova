import { fmtDate } from '../src/lib/figures/format';
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { activeFilterCount, apply, DEFAULT_FILTERS, instrumentKey, topSales, matches, parseFilters, pricePerAcre, serializeFilters, totals, type Transaction } from '../src/lib/figures/sales';

const sales = JSON.parse(fs.readFileSync('data/published/sales.json', 'utf8')) as { meta: any; transactions: Transaction[] };
const txs = sales.transactions;

describe('published sales snapshot', () => {
  it('counts the seven-parcel $2.396M sale once', () => {
    const big = txs.filter((t) => t.price === 2_396_000);
    expect(big).toHaveLength(1);
    expect(big[0]!.parcel_count).toBe(7);
  });
  it('has a parsed date range and no countywide claim fields', () => {
    expect(sales.meta.data_from).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(sales.meta.label).toMatch(/verified reassessment/i);
    expect(sales.meta.county_fips).toBe('51113');
  });
  it('publishes only minimum fields', () => {
    const keys = new Set(txs.flatMap((t) => t.parcels.flatMap((p) => Object.keys(p))));
    expect([...keys].sort()).toEqual(['acreage', 'map_id']);
  });
});

describe('filters', () => {
  it('counts the filters kept under More filters', () => {
    expect(activeFilterCount(DEFAULT_FILTERS)).toBe(0);
    expect(activeFilterCount({ ...DEFAULT_FILTERS, parcel: '21', year: 2024, minAcres: 0 })).toBe(2);
  });
  it('round-trips through the URL', () => {
    const f = { ...DEFAULT_FILTERS, minPrice: 200000, year: 2024, maxAcres: 10, parcel: '21-75', sort: 'price' as const, dir: 'asc' as const };
    expect(parseFilters(new URLSearchParams(serializeFilters(f)))).toEqual(f);
  });
  it('combines sale types with area and keeps unclassified sales under All', () => {
    const vacant = { ...txs[0]!, id: 'vacant', ar: 'west', land_use: 'vacant', price: 150_000, acreage_complete: true, total_acreage: 10 };
    const improved = { ...vacant, id: 'improved', ar: 'east', land_use: 'improved' };
    const unknown = { ...vacant, id: 'unknown', land_use: 'unknown' };
    const sales = [vacant, improved, unknown];
    const land = parseFilters(new URLSearchParams('type=land&area=zip'));
    expect(apply(sales, land)).toEqual([vacant]);
    expect(parseFilters(new URLSearchParams(serializeFilters(land)))).toEqual(land);
    expect(apply(sales, { ...land, type: 'homes' })).toEqual([improved]);
    expect(apply(sales, { ...land, type: 'homes', area: 'west' })).toEqual([]);
    expect(apply(sales, DEFAULT_FILTERS)).toHaveLength(3);
    expect(pricePerAcre(vacant)).toBe(15_000);
    expect(pricePerAcre({ ...vacant, acreage_complete: false })).toBeNull();
  });
  it('ignores junk params', () => {
    const f = parseFilters(new URLSearchParams('minPrice=abc&year=20x4&sort=evil&dir=sideways'));
    expect(f).toEqual(DEFAULT_FILTERS);
  });
  it('finds a bundled sale by any member parcel, case and spacing insensitive', () => {
    const r = apply(txs, { ...DEFAULT_FILTERS, parcel: ' 21-75f ' });
    expect(r.map((t) => t.price)).toEqual([2_396_000]);
  });
  it('acreage filters exclude sales with unknown combined acreage', () => {
    const partial = txs.find((t) => !t.acreage_complete)!;
    expect(matches(partial, { ...DEFAULT_FILTERS, minAcres: 0 })).toBe(false);
    expect(matches(partial, DEFAULT_FILTERS)).toBe(true);
  });
  it('returns an empty list, not an error, for impossible filters', () => {
    const r = apply(txs, { ...DEFAULT_FILTERS, minPrice: 10, maxPrice: 5 });
    expect(r).toEqual([]);
    expect(totals(r)).toEqual({ count: 0, parcels: 0, total: 0, median: null });
  });
  it('sorts by price both ways', () => {
    const asc = apply(txs, { ...DEFAULT_FILTERS, sort: 'price', dir: 'asc' });
    expect(asc[0]!.price! <= asc.at(-1)!.price!).toBe(true);
  });
});

import { share, reliability } from '../src/lib/figures/census';
describe('census helpers', () => {
  it('computes shares with an MOE', () => {
    const s = share({ e: 5742, m: 595 }, { e: 14044, m: null });
    expect(s.pct).toBeCloseTo(40.9, 1);
    expect(s.moe).toBeGreaterThan(0);
  });
  it('flags noisy estimates', () => {
    expect(reliability({ e: 396, m: 171 })).toBe('use caution');
    expect(reliability({ e: 10, m: 20 })).toBe('unreliable');
    expect(reliability({ e: 14044, m: null })).toBe('');
  });
});

describe('fmtDate', () => {
  it('handles day, month and year precision', () => {
    expect(fmtDate('2024-12-27')).toBe('Dec 27, 2024');
    expect(fmtDate('2026-10')).toBe('October 2026');
    expect(fmtDate('2025')).toBe('2025');
    expect(fmtDate(null)).toBe('Unknown');
  });
});

describe('highest sales', () => {
  it('lists the top sales by price, highest first, each once', () => {
    const top = topSales(txs, 5);
    expect(top).toHaveLength(5);
    expect(top[0]!.price).toBe(5_700_000);
    for (let i = 1; i < top.length; i++) expect(top[i - 1]!.price!).toBeGreaterThanOrEqual(top[i]!.price!);
    expect(new Set(top.map((t) => t.id)).size).toBe(5);
  });
  it('keys a sale by its deed instrument', () => {
    const big = txs.find((t) => t.price === 2_396_000)!;
    expect(instrumentKey(big)).toBe(`${big.instrument!.year}-${big.instrument!.number}`);
  });
  it('accepts only zillow.com links keyed by instrument in data/manual/top-sales.yaml', async () => {
    const { parseTopSales, TOP_SALES } = await import('../src/lib/data/manual');
    expect(TOP_SALES.count).toBeGreaterThan(0);
    const text = fs.readFileSync('data/manual/top-sales.yaml', 'utf8');
    expect(parseTopSales(text.replace('zillow: {}', 'zillow: { "2022-909": "https://www.zillow.com/homedetails/x/1_zpid/" }')).zillow['2022-909']).toMatch(/zillow/);
    expect(() => parseTopSales(text.replace('zillow: {}', 'zillow: { "2022-909": "https://example.com/photo.jpg" }'))).toThrow();
    expect(() => parseTopSales(text.replace('zillow: {}', 'zillow: { "22-909": "https://www.zillow.com/x/" }'))).toThrow();
    const extra = 'extra:\n  - { date: "2025-06-01", price: 4500000, parcels: ["12-34"], source: { name: "Deed", url: "https://example.gov/deed" } }\n';
    expect(parseTopSales(text.replace('extra: []\n', extra)).extra[0]!.price).toBe(4_500_000);
    expect(() => parseTopSales(text.replace('extra: []\n', extra.replace(', source: { name: "Deed", url: "https://example.gov/deed" }', '')))).toThrow();
  });
});
