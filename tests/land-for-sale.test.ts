import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { landBlock, landForSale, landForSaleList } from '../src/lib/pages/land';
import { LAND_FOR_SALE, parseLandForSale } from '../src/lib/site/land-for-sale';

const text = fs.readFileSync('src/content/land-for-sale.yaml', 'utf8');
const areas = JSON.parse(fs.readFileSync('data/published/areas.json', 'utf8'));
const lot = (over: Record<string, unknown> = {}) => ({ address: 'Lot 1, Ruth Rd', price: 150000, acres: 10, parcel: 'w-1', url: 'https://www.zillow.com/homedetails/x/', ...over });
const tags = { 'w-1': { ar: 'west' }, 'w-2': { ar: 'west' }, 'e-1': { ar: 'east' }, 'o-1': { ar: 'other' } };

describe('land for sale, 3 to 20 acres', () => {
  it('reads the file and shows on the homepage land section', () => {
    expect([LAND_FOR_SALE.min, LAND_FOR_SALE.max]).toEqual([3, 20]);
    expect(LAND_FOR_SALE.searches.every((s) => s.url.startsWith('https://'))).toBe(true);
    const block = landBlock('/')!;
    expect(block.forSale.heading).toMatch(/3 to 20 acres/);
    expect(block.forSale.checked).toMatch(/\d{4}$/);
  });
  it('fails the build on a lot outside the acreage range', () => {
    const withLot = (acres: number) => text.replace('listings:\n', `listings:\n  - { address: "Lot 1, Ruth Rd", price: 100000, acres: ${acres}, parcel: 38-16B, url: "https://www.zillow.com/x/" }\n`);
    expect(() => parseLandForSale(withLot(2.5))).toThrow(/outside 3 to 20/);
    expect(() => parseLandForSale(withLot(25))).toThrow(/outside 3 to 20/);
    expect(parseLandForSale(withLot(3)).listings).toHaveLength(LAND_FOR_SALE.listings.length + 1);
    expect(parseLandForSale(withLot(20)).listings).toHaveLength(LAND_FOR_SALE.listings.length + 1);
  });
  it('needs a parcel ID and an https link', () => {
    expect(() => parseLandForSale(text.replace('listings:\n', 'listings:\n  - { address: "Lot 1", price: 1, acres: 5, url: "https://a.com/" }\n'))).toThrow(/parcel/);
    expect(() => parseLandForSale(text.replace('listings:\n', 'listings:\n  - { address: "Lot 1", price: 1, acres: 5, parcel: 38-16B, url: "http://a.com/" }\n'))).toThrow(/url/);
  });
  it('lists lots cheapest per acre first, with a parcel link', () => {
    const out = landForSale('/', tags, { ...LAND_FOR_SALE, listings: [lot(), lot({ address: 'Lot 2', parcel: 'w-2', price: 60000, acres: 6, listed: '2026-11-02' })] });
    expect(out.listings.map((l) => l.address)).toEqual(['Lot 2', 'Lot 1, Ruth Rd']);
    expect(out.summary).toBe('2 lots listed when we last checked, from $10,000 per acre.');
    expect(out.listings[0]).toMatchObject({ price: '$60,000', acres: '6', perAcre: '$10,000 per acre', listed: 'Listed Nov 2, 2026', parcelHref: '/parcels/?q=w-2' });
  });
  it('fails on a lot that is not toward the Blue Ridge or has an unknown parcel', () => {
    expect(() => landForSale('/', tags, { ...LAND_FOR_SALE, listings: [lot({ parcel: 'e-1' })] })).toThrow(/not toward the Blue Ridge/);
    expect(() => landForSale('/', tags, { ...LAND_FOR_SALE, listings: [lot({ parcel: 'x-9' })] })).toThrow(/unknown parcel/);
    expect(() => landForSale('/', tags, { ...LAND_FOR_SALE, listings: [lot({ parcel: 'o-1' })] })).toThrow(/not toward the Blue Ridge/);
  });
  it('lets in a lot marked nearby only when it is just outside ZIP 22727', () => {
    const out = landForSale('/', tags, { ...LAND_FOR_SALE, listings: [lot({ parcel: 'o-1', nearby: true })] });
    expect(out.listings[0].nearby).toBe(true);
    expect(() => landForSale('/', tags, { ...LAND_FOR_SALE, listings: [lot({ nearby: true })] })).toThrow(/not just outside ZIP 22727/);
    expect(() => landForSale('/', tags, { ...LAND_FOR_SALE, listings: [lot({ parcel: 'e-1', nearby: true })] })).toThrow(/not just outside/);
  });
  it('places every entered lot in the published area data', () => {
    expect(LAND_FOR_SALE.listings.length).toBeGreaterThan(0);
    expect(landForSale('/', areas.parcels).listings).toHaveLength(LAND_FOR_SALE.listings.length);
    expect(landForSaleList('/')?.listings.map((l) => l.parcel)).toEqual(expect.arrayContaining(LAND_FOR_SALE.listings.map((l) => l.parcel)));
  });
});
