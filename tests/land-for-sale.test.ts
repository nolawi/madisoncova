import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { landBlock } from '../src/lib/pages/land';
import { mappedParcel } from '../src/lib/pages/land-for-sale/checklist';
import { priceHistory } from '../src/lib/pages/land-for-sale/history';
import { landForSale, landForSaleList, nearbyOutlines } from '../src/lib/pages/land-for-sale/lots';
import { landForSaleGeo } from '../src/lib/pages/land-for-sale/map';
import { landForSaleSchema } from '../src/lib/pages/land-for-sale/schema';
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
    expect(() => parseLandForSale(text.replace('listings:\n', 'listings:\n  - { address: "Lot 1", price: 1, acres: 5, url: "https://a.com/" }\n'))).toThrow(/needs a parcel/);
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
    expect(landForSaleList('/')?.listings.map((l) => l.parcel)).toEqual(expect.arrayContaining(LAND_FOR_SALE.listings.flatMap((l) => l.parcel ?? [])));
  });
  it('places a lot over the county line at its listing pin, inside its nearby area', () => {
    const pin = (at: [number, number]) => lot({ parcel: undefined, county: '51157', at, address: 'Padua Ln' });
    const nearby = nearbyOutlines();
    const out = landForSale('/', tags, { ...LAND_FOR_SALE, listings: [pin([-78.2646, 38.6798])] }, { nearby });
    const l = out.listings[0];
    expect(l).toMatchObject({ parcel: 'RAPPAHANNOCK-1', pin: [-78.2646, 38.6798], where: 'Near Sperryville, over the county line', county: 'Rappahannock County, Virginia', drive: null });
    expect(l.checklist.find((r) => r.check === 'Zoning')!.confirm!.url).toMatch(/rappahannockcountyva/);
    expect(l.checklist.find((r) => r.check === 'Perc test and septic')!.confirm!.url).toMatch(/rappahannock-rapidan/);
    expect(l.checklist.find((r) => r.check === 'Acreage and boundaries')!.known).toMatch(/No free parcel map for Rappahannock County/);
    // The pin must sit inside the Sperryville area (areas.geojson): one in the Town of Madison fails.
    expect(() => landForSale('/', tags, { ...LAND_FOR_SALE, listings: [pin([-78.2586, 38.3794])] }, { nearby })).toThrow(/pin is outside the .*area/);
    const geo = landForSaleGeo(out.listings, {}, '/parcels/');
    expect(geo[0].geometry.coordinates).toEqual([-78.2646, 38.6798]);
    expect(geo[0].properties).toMatchObject({ precision: 'approximate', kind: expect.stringContaining('Near Sperryville') });
  });
  it('uses the county parcel and health district for a lot near Stanardsville (Greene)', () => {
    const at: [number, number] = [-78.4914, 38.2377];
    const record = { parcels: ['57-7-5'], acres: 5.62, flood: { zones: ['A'], share: 0.282 } };
    const greene = lot({ parcel: undefined, county: '51079', at, acres: 5.86, record });
    const [l] = landForSale('/', tags, { ...LAND_FOR_SALE, listings: [greene] }, { nearby: nearbyOutlines() }).listings;
    expect(l).toMatchObject({ parcel: 'GREENE-1', mapped: '57-7-5', where: 'Near Stanardsville, over the county line' });
    const row = (check: string) => l.checklist.find((r) => r.check === check)!;
    expect(row('Zoning').confirm!.url).toMatch(/greenecountyva/);
    expect(row('Perc test and septic').confirm!.url).toMatch(/vdh\.virginia\.gov\/blue-ridge/);
    expect(row('Flood zone')).toMatchObject({ ok: true, known: 'Zone A on about 28% of the parcel (FEMA map)' });
    expect(row('Acreage and boundaries').known).toMatch(/5\.62 acres \(parcel 57-7-5/);
    expect(landForSaleGeo([l], {}, '/parcels/')[0].properties.precision).toBe('exact');
    // Each ZIP in a county has its own place name, and a lot split from a bigger parcel is only roughly placed.
    const dyke = lot({ parcel: undefined, county: '51079', at: [-78.5849, 38.2784], acres: 8, record: { parcels: ['33-4-1'], acres: 78.64 } });
    const [d] = landForSale('/', tags, { ...LAND_FOR_SALE, listings: [dyke] }, { nearby: nearbyOutlines() }).listings;
    expect(d).toMatchObject({ place: 'Dyke', zip: '22935', where: 'Near Dyke, over the county line' });
    expect(landForSaleGeo([d], {}, '/parcels/')[0].properties.precision).toBe('approximate');
    expect(() => parseLandForSale(text.replace('    parcel: 22-22\n', '    parcel: 22-22\n    record: { parcels: [22-22], acres: 5 }\n'))).toThrow(/record is only for/);
  });
  it('needs a pin and no parcel for an edge-county lot, and a parcel for a Madison lot', () => {
    const add = (row: string) => text.replace('listings:\n', `listings:\n  - ${row}\n`);
    expect(() => parseLandForSale(add('{ address: "Lot 1", price: 1, acres: 5, county: "51157", url: "https://a.com/" }'))).toThrow(/needs `at`/);
    expect(() => parseLandForSale(add('{ address: "Lot 1", price: 1, acres: 5, county: "51157", parcel: 38-16B, at: [-78.26, 38.68], url: "https://a.com/" }'))).toThrow(/needs `at`/);
    expect(() => parseLandForSale(add('{ address: "Lot 1", price: 1, acres: 5, county: "51999", at: [-78.26, 38.68], url: "https://a.com/" }'))).toThrow(/not in the region/);
    expect(() => parseLandForSale(add('{ address: "Lot 1", price: 1, acres: 5, at: [-78.26, 38.68], url: "https://a.com/" }'))).toThrow(/needs a parcel/);
  });
  it('builds a plain buyer checklist for each lot from the listing and the county map', () => {
    const out = landForSale('/', tags, { ...LAND_FOR_SALE, listings: [lot({ facts: { septic: 'Perc approved', zoning: 'A-1', land: 'Wooded', taxes: 784, taxYear: 2026 }, caution: 'Confirm it is still for sale.' })] }, {
      parcels: { 'w-1': { a: 37.45, f: ['A'], fs: 0.12 } }, drive: { 'w-1': { min: 9.9 } },
    });
    const l = out.listings[0];
    const row = (c: string) => l.checklist.find((r) => r.check === c)!;
    expect(l.checklist.map((r) => r.check)).toEqual(['Zoning', 'Perc test and septic', 'Well or water', 'Electric', 'Road access', 'Flood zone',
      'Acreage and boundaries', 'Building permit', 'Conservation easement', 'Taxes']);
    expect(row('Zoning')).toMatchObject({ known: 'A-1', ok: true, confirm: { label: 'Zoning & Planning office' } });
    expect(row('Well or water')).toMatchObject({ known: 'Not stated in the listing', ok: false });
    expect(row('Electric').confirm).toBeNull();
    expect(row('Flood zone').known).toBe('Zone A on about 12% of the parcel (FEMA map)');
    expect(row('Acreage and boundaries').known).toBe('Parcel w-1 maps at 37.45 acres; this lot was split from it');
    expect(row('Taxes').known).toBe('$784 a year (2026); ask about land use taxation');
    expect([l.land, l.drive, l.caution]).toEqual(['Wooded', 'About 10 min to town', 'Confirm it is still for sale.']);
    const bare = landForSale('/', tags, { ...LAND_FOR_SALE, listings: [lot()] }).listings[0];
    expect([bare.drive, bare.checklist.find((r) => r.check === 'Flood zone')?.known]).toEqual([null, 'Not on the county map']);
  });
  it('compares the mapped parcel with the listed acreage', () => {
    expect(mappedParcel('37-7K', 10.03, 10)).toBe('10.03 acres (parcel 37-7K, from the map outline)');
    expect(mappedParcel('48-13O', 4.77, 10.56)).toBe('Parcel 48-13O maps at 4.77 acres, less than listed: check the survey, or whether the sale takes in more parcels');
  });
  it('rejects unknown fact keys', () => {
    expect(() => parseLandForSale(text.replace('    facts:\n', '    facts:\n      view: "Big"\n'))).toThrow(/facts/);
  });
  it('puts the top pick and starred lots first, then the watch list', () => {
    const out = landForSale('/', tags, { ...LAND_FOR_SALE, listings: [
      lot({ address: 'Watch', price: 10000 }), lot({ address: 'Star', parcel: 'w-2', price: 500000, pick: 'star' }), lot({ address: 'Top', price: 900000, pick: 'top', why: 'Perc tested' }),
    ] });
    expect(out.listings.map((l) => [l.address, l.n, l.pick])).toEqual([['Top', 1, 'top'], ['Star', 2, 'star'], ['Watch', 3, null]]);
    expect(out.listings[0].why).toBe('Perc tested');
    expect(out.summary).toBe('2 starred picks ($900,000 and $500,000) and 1 more on the watch list.');
    const three = landForSale('/', tags, { ...LAND_FOR_SALE, listings: [lot({ price: 65000, pick: 'star' }), lot({ price: 199900, pick: 'star' }), lot({ price: 99000, pick: 'star' })] });
    expect(three.summary).toBe('3 starred picks ($65,000 to $199,900) and 0 more on the watch list.');
  });
  it('sums up a price history from the first asking price', () => {
    const h = priceHistory([
      { date: '2025-04-30', event: 'listed', price: 399900 }, { date: '2026-02-04', event: 'removed', price: 299000 },
      { date: '2026-12-01', event: 'cut', price: 199900 },
    ], 199900, '2026-12-19');
    expect(h.since).toBe('Down $200,000 (50%) from $399,900 first asked; on the market 20 months');
    expect(h.history).toEqual(['Apr 30, 2025: Listed at $399,900', 'Feb 4, 2026: Taken off the market at $299,000', 'Dec 1, 2026: Cut to $199,900']);
    expect(priceHistory([{ date: '2026-09-14', event: 'listed', price: 189000 }], 189000, '2026-12-19').since).toBe('No price change since it was listed at $189,000; on the market 3 months');
    expect(priceHistory([{ date: '2026-12-10', event: 'listed', price: 1 }], 1, '2026-12-19').since).toMatch(/listed this month$/);
    expect(priceHistory([], 1, '2026-12-19')).toEqual({ history: [], since: null });
  });
  it('checks the price history and picks in the file', () => {
    const picks = LAND_FOR_SALE.listings.filter((l) => l.pick);
    expect(picks.map((l) => l.price).every((p) => p < 200000)).toBe(true);
    expect(() => parseLandForSale(text.replace('event: cut, price: 199900', 'event: cut, price: 199000'))).toThrow(/last history price/);
    expect(() => parseLandForSale(text.replace('{ date: 2025-07-09,', '{ date: 2024-07-09,'))).toThrow(/date order/);
    expect(() => parseLandForSale(text.replace('    pick: star\n', ''))).toThrow(/why needs a pick/);
  });
  it('puts each lot on the homepage map at its parcel, spreading lots that share one', () => {
    const lots = landForSale('/', tags, { ...LAND_FOR_SALE, listings: [lot(), lot({ address: 'Lot 2, Ruth Rd', pick: 'star', why: 'Cheap and flat' }), lot({ parcel: 'w-2' })] }).listings;
    const pts = landForSaleGeo(lots, { 'w-1': { a: 20, c: [-78.3, 38.4] } }, '/parcels/');
    expect(pts).toHaveLength(2); // w-2 has no mapped center
    expect(pts.every((p) => p.properties.layer === 'land' && p.properties.precision === 'approximate')).toBe(true);
    expect(pts[0].geometry.coordinates).not.toEqual(pts[1].geometry.coordinates);
    expect(pts.find((p) => p.properties.pick === 'star')?.properties.name).toMatch(/^★ Lot 2/);
    expect(pts[0].properties.href).toMatch(/^\/parcels\/\?lot=\d+#lot-\d+$/);
  });
  it('describes each lot in JSON-LD without offers, placed at its parcel center', () => {
    const out = landForSale('/', tags, { ...LAND_FOR_SALE, checked: '2026-12-19', listings: [lot({ listed: '2026-11-02' }), lot({ address: 'Syria lot', parcel: 'o-1', nearby: true })] });
    const ld = landForSaleSchema(out, 'https://x.example/parcels/', { 'w-1': { c: [-78.3, 38.4] } })!;
    expect(ld['@type']).toBe('ItemList');
    expect(ld.itemListElement).toHaveLength(2);
    const [a, b] = ld.itemListElement.map((e) => e.item);
    expect(a.url).toMatch(/^https:\/\/x\.example\/parcels\/#lot-\d$/);
    expect(a.datePosted).toBe('2026-11-02');
    expect(a.dateModified).toBe('2026-12-19');
    expect(a.about.geo).toEqual({ '@type': 'GeoCoordinates', longitude: -78.3, latitude: 38.4 });
    expect(a.about.address.postalCode).toBe('22727');
    expect(b.about.address.postalCode).toBeUndefined();
    expect(b.about.geo).toBeUndefined();
    expect(JSON.stringify(ld)).not.toMatch(/"offers"|"Offer"/);
    expect(landForSaleSchema({ ...out, listings: [] }, 'https://x.example/parcels/')).toBeNull();
  });
});
