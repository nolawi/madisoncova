// "Room to build west of town" (issue #71): land west of the Town of Madison by tract size, beside the county's
// verified sales of each size. Shown on the homepage as "Land west of town" (#138); the market page links to it.
import { load } from '../data';
import { westFigures } from '../figures/areas';
import { fmtDate, fmtDay, fmtN, usd, usdRound } from '../figures/format';
import { landBySize } from '../figures/land';
import { LAND } from '../site/land';
import { LAND_FOR_SALE } from '../site/land-for-sale';
import { source } from '../site/sources';

export function roomToBuild(base: string) {
  const areas = load('areas');
  const parcels = load('parcels');
  const sales = load('sales');
  if (!areas || !parcels || !sales) return null;
  const land = landBySize({ area: 'west', tags: areas, acres: parcels.parcels, sales: sales.transactions });
  if (!land) return null;
  const west = areas.meta.areas.find((a) => a.id === 'west');
  const span = land.years ? (land.years[0] === land.years[1] ? `${land.years[0]}` : `${land.years[0]} to ${land.years[1]}`) : '';
  const big = land.large;
  return {
    note: west?.note ?? '',
    span,
    /** Tracts of 25 acres or more west of town, for the homepage tile. */
    large: big, zip: areas.meta.zip,
    lead: `Toward the Blue Ridge in ZIP ${areas.meta.zip}, ${fmtN(big.parcels)} tracts of ${big.min} acres or more hold ${fmtN(big.acres)} acres, ${big.share}% of the land there.`
      + ` The county verified ${big.sales} sale${big.sales === 1 ? '' : 's'} of that size there${span ? ` from ${span}` : ''}.`,
    rows: land.bands.map((b) => ({ label: b.label, parcels: fmtN(b.parcels), acres: fmtN(b.acres), share: `${b.share}%`, sales: String(b.sales) })),
    total: { parcels: fmtN(land.parcels), acres: fmtN(land.acres), sales: String(land.bands.reduce((s, b) => s + b.sales, 0)) },
    salesHref: `${base}sales/`,
    caveat: 'Verified sales are the subset of recorded deeds the county reassessor screened, with uneven coverage before August 2024, '
      + 'so more land changed hands than this shows. No public list of land for sale covers the county. Parcel acreage is mapped from VGIN outlines; '
      + 'a sale is sized by its total acreage and placed by its largest parcel.',
  };
}

/**
 * The homepage "Land west of town" section (issue #138): three headline figures (acres west of town, the share in
 * large tracts, the median price per acre for 25 acres or more), the tract-size table and the sources, with the
 * words from src/content/land.yaml. Null when the area data is missing. Throws on an unknown source key.
 */
export function landBlock(base: string) {
  const room = roomToBuild(base);
  const areas = load('areas');
  const sales = load('sales');
  if (!room || !areas || !sales) return null;
  const land = landBySize({ area: 'west', tags: areas, acres: load('parcels')!.parcels, sales: sales.transactions })!;
  const per = westFigures(areas, sales.transactions)?.perAcre ?? null;
  const span = `${fmtDate(sales.meta.data_from)} to ${fmtDate(sales.meta.data_through)}`;
  const figures = [
    { figure: fmtN(land.acres), label: LAND.figures.acres, detail: `${fmtN(land.parcels)} parcels with mapped acreage.` },
    { figure: `${land.large.share}%`, label: LAND.figures.large,
      detail: `${fmtN(land.large.parcels)} tracts hold ${fmtN(land.large.acres)} acres. ${land.huge.share}% of the land is in ${fmtN(land.huge.parcels)} tracts of ${land.huge.min} acres or more.` },
    ...(per ? [{ figure: usdRound(per.west), label: `${LAND.figures.perAcre}: only ${per.westN} sales, buildings included`,
      detail: `County-verified sales, ${span}${per.rest ? `. Rest of the county: ${usdRound(per.rest)} (${per.restN} sales)` : ''}.` }] : []),
  ];
  return {
    heading: LAND.heading, intro: LAND.intro, table: LAND.table, caveat: LAND.caveat, checked: fmtDay(LAND.checked),
    lead: room.lead, note: room.note, span: room.span, rows: room.rows, total: room.total, salesHref: room.salesHref,
    figures, official: LAND.sources.map((k) => source(k)),
    forSale: landForSale(base, areas.parcels, LAND_FOR_SALE, { parcels: load('parcels')?.parcels, drive: load('drive')?.parcels }),
  };
}

type ForSaleCopy = typeof LAND_FOR_SALE;

/**
 * "Land for sale now: 3 to 20 acres": the lots entered by hand in src/content/land-for-sale.yaml, cheapest per acre
 * first, each with its price per acre and a parcel lookup link. Throws when a lot's parcel is not in
 * data/published/areas.json or is not toward the Blue Ridge (or, for a lot marked `nearby`, not just outside ZIP 22727),
 * so a lot in the wrong place fails the build.
 */
/** County data for a lot's parcel: mapped acreage and flood flags (parcels.json), estimated drive to town (drive.json). */
interface CountyData {
  parcels?: Record<string, { a?: number; f?: string[]; fs?: number }>;
  drive?: Record<string, { min?: number }>;
}

/**
 * The county's mapped acreage for a lot's parcel, beside the listed acreage: the same lot when they agree within 15%,
 * otherwise a lot split from a bigger parcel or one that spans more parcels than the one named.
 */
export function mappedParcel(parcel: string, mapped: number, listed: number): string {
  const a = `${mapped.toLocaleString('en-US', { maximumFractionDigits: 2 })} acres`;
  if (Math.abs(mapped - listed) <= listed * 0.15) return `${a} (parcel ${parcel}, from the map outline)`;
  return mapped > listed
    ? `Parcel ${parcel} maps at ${a}; this lot was split from it`
    : `Parcel ${parcel} maps at ${a}; the lot takes in more than this parcel`;
}

/** Listing facts in display order, with their labels. */
const FACT_ROWS = [['septic', 'Septic'], ['water', 'Water'], ['power', 'Power'], ['access', 'Road'], ['zoning', 'Zoning'], ['land', 'The land']] as const;

export function landForSale(base: string, tags: Record<string, { ar: string }>, copy: ForSaleCopy = LAND_FOR_SALE, county: CountyData = {}) {
  const listings = copy.listings.map((l) => {
    const ar = tags[l.parcel]?.ar;
    if (!ar) throw new Error(`land-for-sale.yaml: ${l.address}: unknown parcel ${l.parcel}`);
    // `nearby: true` lets in a lot just past the ZIP 22727 line toward the Blue Ridge (area `other`), never one east of town.
    const ok = l.nearby ? ar === 'other' : ar === 'west';
    if (!ok) throw new Error(`land-for-sale.yaml: ${l.address}: parcel ${l.parcel} is ${l.nearby ? 'not just outside ZIP 22727' : 'not toward the Blue Ridge'} (${ar})`);
    const perAcre = l.price / l.acres;
    const f = l.facts ?? {};
    const facts: { label: string; value: string }[] = FACT_ROWS.flatMap(([k, label]) => (f[k] ? [{ label, value: f[k] }] : []));
    if (f.taxes !== undefined) facts.push({ label: 'Taxes', value: `${usd(f.taxes)} a year${f.taxYear ? ` (${f.taxYear})` : ''}` });
    const p = county.parcels?.[l.parcel];
    const min = county.drive?.[l.parcel]?.min;
    const records = [
      ...(p?.a ? [{ label: 'Mapped parcel', value: mappedParcel(l.parcel, p.a, l.acres) }] : []),
      ...(p ? [{ label: 'FEMA flood map', value: p.f?.length ? `Zone ${p.f.join(', ')} on about ${Math.round((p.fs ?? 0) * 100)}% of the parcel` : 'No flood zone on the parcel' }] : []),
      ...(min !== undefined ? [{ label: 'Drive to town', value: `About ${Math.round(min)} minutes (estimated)` }] : []),
    ];
    return {
      facts, records, caution: l.caution ?? null, priceN: l.price,
      address: l.address, url: l.url, note: l.note ?? null, perAcreN: perAcre, parcel: l.parcel, nearby: l.nearby === true,
      price: usd(l.price), acres: l.acres.toLocaleString('en-US', { maximumFractionDigits: 2 }),
      perAcre: `${usdRound(perAcre)} per acre`, listed: l.listed ? `Listed ${fmtDate(l.listed)}` : null,
      parcelHref: `${base}parcels/?q=${encodeURIComponent(l.parcel)}`,
    };
  }).sort((a, b) => a.perAcreN - b.perAcreN);
  const n = listings.length;
  const summary = n
    ? `${n} lot${n === 1 ? '' : 's'} listed when we last checked, from ${listings[0].perAcre}.`
    : copy.empty;
  return {
    heading: copy.heading, intro: copy.intro, note: copy.note, summary,
    checked: fmtDay(copy.checked), searches: copy.searches, listings, mapHref: `${base}parcels/`,
  };
}

/** The land for sale list on its own (for the parcel lookup page), or null when the area data is missing. */
export function landForSaleList(base: string) {
  const areas = load('areas');
  return areas ? landForSale(base, areas.parcels, LAND_FOR_SALE, { parcels: load('parcels')?.parcels, drive: load('drive')?.parcels }) : null;
}
