// "Room to build west of town" (issue #71): land west of the Town of Madison by tract size, beside the county's
// verified sales of each size. Shown on the homepage as "Land west of town" (#138); the market page links to it.
import { load, loadGeo, regionCounties, type RegionCounty } from '../data';
import { contains, westFigures, type Geometry } from '../figures/areas';
import { fmtDate, fmtDay, fmtN, listNames, usd, usdRound } from '../figures/format';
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
    forSale: landForSale(base, areas.parcels, LAND_FOR_SALE, { parcels: load('parcels')?.parcels, drive: load('drive')?.parcels, nearby: nearbyOutlines() }),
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
  /** The `nearby` area outlines over the county line by county FIPS (areas.geojson, #234): a pin lot must sit inside one. */
  nearby?: Record<string, NearbyArea[]>;
}

interface NearbyArea { zip: string; outline: Geometry }

/** The `nearby` area outlines (areas.geojson, #234) by county FIPS, each with its ZIP. */
export function nearbyOutlines(): Record<string, NearbyArea[]> {
  const out: Record<string, NearbyArea[]> = {};
  for (const f of loadGeo('areas')?.features ?? []) {
    if (f.properties.layer === 'nearby') (out[String(f.properties.county)] ??= []).push({ zip: String(f.properties.zip), outline: f.geometry as Geometry });
  }
  return out;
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
    : `Parcel ${parcel} maps at ${a}, less than listed: check the survey, or whether the sale takes in more parcels`;
}

/** One line of a lot's buyer checklist: what we know, whether it is settled, and who confirms it. */
export interface CheckRow { check: string; known: string; ok: boolean; confirm: { label: string; url: string } | null }

const floodWords = (zones?: string[], share = 0) => (zones?.length ? `Zone ${zones.join(', ')} on about ${Math.round(share * 100)}% of the parcel (FEMA map)` : 'None on the parcel (FEMA map)');

const NOT_STATED = 'Not stated in the listing';

/**
 * A lot's buyer checklist in plain words (the items of src/content/checklist.yaml that apply to land): what the
 * listing says or the county map shows for each, marked settled or "ask", with the office that gives the official answer.
 */
function lotChecklist(f: NonNullable<ForSaleCopy['listings'][number]['facts']>, parcel: string, listed: number,
  p?: { a?: number; f?: string[]; fs?: number }, edge: RegionCounty | null = null,
  record?: ForSaleCopy['listings'][number]['record']): CheckRow[] {
  // A lot in an edge county: its own county offices confirm zoning, deeds, permits and taxes, and its own health
  // district well and septic (sources.yaml `region` offices and health). `record` holds its parcel's mapped acreage and
  // flood zones when the state parcel layer has that county (Greene); Rappahannock has no free parcel map.
  const from = (k: string) => {
    const s = source((edge && EDGE_OFFICE.has(k) && edge.offices) || (k === 'vdhDistrict' && edge?.health) || k);
    return { label: s.label ?? s.name, url: s.url };
  };
  if (edge) {
    const noMap = `No free parcel map for ${edge.name.split(',')[0]}`;
    return [
      { check: 'Zoning', known: f.zoning ?? NOT_STATED, ok: f.zoning !== undefined, confirm: from('planning') },
      { check: 'Perc test and septic', known: f.septic ?? NOT_STATED, ok: f.septic !== undefined, confirm: from('vdhDistrict') },
      { check: 'Well or water', known: f.water ?? NOT_STATED, ok: f.water !== undefined, confirm: from('vdhDistrict') },
      { check: 'Electric', known: f.power ?? NOT_STATED, ok: f.power !== undefined, confirm: null },
      { check: 'Road access', known: f.access ?? NOT_STATED, ok: f.access !== undefined, confirm: from('clerk') },
      { check: 'Flood zone', ok: !!record, confirm: from('fema'), known: record ? floodWords(record.flood?.zones, record.flood?.share) : 'Not checked here: look the lot up on the FEMA map' },
      { check: 'Acreage and boundaries', ok: !!record, confirm: from('clerk'),
        known: record ? mappedParcel(record.parcels.join(' and '), record.acres, listed) : `${noMap}: ask for the survey or plat` },
      { check: 'Building permit', ok: false, confirm: from('building'), known: 'Needed before you build a house, well or septic' },
      { check: 'Conservation easement', ok: false, confirm: from('vofMap'), known: 'Not checked: look the lot up on the VOF map' },
      { check: 'Taxes', ok: f.taxes !== undefined, confirm: from('revenue'),
        known: f.taxes !== undefined ? `${usd(f.taxes)} a year${f.taxYear ? ` (${f.taxYear})` : ''}; ask about land use taxation` : NOT_STATED },
    ];
  }
  const said = (v: string | undefined, check: string, confirm: CheckRow['confirm']): CheckRow =>
    ({ check, known: v ?? NOT_STATED, ok: v !== undefined, confirm });
  return [
    said(f.zoning, 'Zoning', from('planning')),
    said(f.septic, 'Perc test and septic', from('vdhDistrict')),
    said(f.water, 'Well or water', from('vdhDistrict')),
    said(f.power, 'Electric', null),
    said(f.access, 'Road access', from('clerk')),
    { check: 'Flood zone', ok: !!p, confirm: from('fema'),
      known: p ? floodWords(p.f, p.fs) : 'Not on the county map' },
    { check: 'Acreage and boundaries', ok: !!p?.a, confirm: from('clerk'), known: p?.a ? mappedParcel(parcel, p.a, listed) : 'Not on the county map' },
    { check: 'Building permit', ok: false, confirm: from('building'), known: 'Needed before you build a house, well or septic' },
    { check: 'Conservation easement', ok: false, confirm: from('vofMap'), known: 'Not checked: look the parcel up on the VOF map' },
    { check: 'Taxes', ok: f.taxes !== undefined, confirm: from('revenue'),
      known: f.taxes !== undefined ? `${usd(f.taxes)} a year${f.taxYear ? ` (${f.taxYear})` : ''}; ask about land use taxation` : NOT_STATED },
  ];
}

/** Madison offices that a lot over the county line asks of its own county instead (pipeline/sources.yaml `offices`). */
const EDGE_OFFICE = new Set(['planning', 'clerk', 'building', 'revenue']);

/** Picks first (the top pick, then starred), then the watch list; each group cheapest per acre first. */
const PICK_ORDER = { top: 0, star: 1, none: 2 } as const;

const EVENT_WORDS = { listed: 'Listed at', cut: 'Cut to', raised: 'Raised to', removed: 'Taken off the market at', relisted: 'Back on the market at' } as const;

/**
 * A lot's price history (newest last in the file) as dated lines, and a one-line summary: how far the price has come
 * down from the first asking price, and how long since it was first listed, as of the day the list was checked.
 */
export function priceHistory(steps: { date: string; event: keyof typeof EVENT_WORDS; price: number }[], price: number, asOf: string) {
  if (!steps.length) return { history: [] as string[], since: null as string | null };
  const first = steps[0];
  const months = Math.max(0, Math.round((Date.parse(asOf) - Date.parse(first.date)) / (30.44 * 86400000)));
  const drop = first.price - price;
  const age = months < 1 ? 'listed this month' : `on the market ${months} month${months === 1 ? '' : 's'}`;
  const since = drop > 0
    ? `Down ${usd(drop)} (${Math.round((drop / first.price) * 100)}%) from ${usd(first.price)} first asked; ${age}`
    : `No price change since it was listed at ${usd(first.price)}; ${age}`;
  return { history: steps.map((x) => `${fmtDate(x.date)}: ${EVENT_WORDS[x.event]} ${usd(x.price)}`), since };
}

export function landForSale(base: string, tags: Record<string, { ar: string }>, copy: ForSaleCopy = LAND_FOR_SALE, county: CountyData = {}) {
  const region = regionCounties();
  const listings = copy.listings.map((l, i) => {
    const edge = l.county && l.county !== region[0].fips ? region.find((c) => c.fips === l.county) ?? null : null;
    let parcel: string;
    let zip: string | null = null;
    if (edge) {
      // A lot in an edge county (#235) sits at the listing's map pin: it must be outside Madison County.
      if (!l.at) throw new Error(`land-for-sale.yaml: ${l.address}: a lot in ${edge.name} needs \`at\``);
      const areas = county.nearby?.[edge.fips];
      const area = areas?.find((a) => contains(a.outline, l.at![0], l.at![1]));
      if (areas && !area) throw new Error(`land-for-sale.yaml: ${l.address}: its pin is outside the ${listNames(edge.zips.map((z) => edge.places?.[z] ?? z))} area (data/manual/areas.yaml nearby)`);
      zip = area?.zip ?? edge.zips[0];
      parcel = `${edge.short.toUpperCase()}-${i + 1}`;
    } else {
      parcel = l.parcel!;
      const ar = tags[parcel]?.ar;
      if (!ar) throw new Error(`land-for-sale.yaml: ${l.address}: unknown parcel ${parcel}`);
      // `nearby: true` lets in a lot just past the ZIP 22727 line toward the Blue Ridge (area `other`), never one east of town.
      const ok = l.nearby ? ar === 'other' : ar === 'west';
      if (!ok) throw new Error(`land-for-sale.yaml: ${l.address}: parcel ${parcel} is ${l.nearby ? 'not just outside ZIP 22727' : 'not toward the Blue Ridge'} (${ar})`);
    }
    const perAcre = l.price / l.acres;
    const p = edge ? undefined : county.parcels?.[parcel];
    const min = edge ? undefined : county.drive?.[parcel]?.min;
    const checklist = lotChecklist(l.facts ?? {}, parcel, l.acres, p, edge, l.record);
    // Visitors look for the area, not the county (#237): "Near Sperryville, over the county line".
    const place = edge ? edge.places?.[zip!] ?? null : null;
    const where = edge ? `Near ${place ?? edge.name.split(',')[0]}, over the county line` : l.nearby ? 'just outside ZIP 22727' : null;
    return {
      pick: l.pick ?? null, why: l.why ?? null, ...priceHistory(l.history ?? [], l.price, copy.checked),
      checklist, land: l.facts?.land ?? null, drive: min !== undefined ? `About ${Math.round(min)} min to town` : null,
      caution: l.caution ?? null, priceN: l.price,
      address: l.address, url: l.url, note: l.note ?? null, perAcreN: perAcre, parcel, nearby: l.nearby === true,
      where, pin: l.at ?? null, mapped: l.record ? l.record.parcels.join(' and ') : null,
      /** The lot is its whole mapped parcel, so its place on the map is exact (not split from a bigger one). */
      onParcel: !!l.record && l.record.acres <= l.acres * 1.15, county: edge?.name ?? null, place, zip,
      price: usd(l.price), acres: l.acres.toLocaleString('en-US', { maximumFractionDigits: 2 }),
      perAcre: `${usdRound(perAcre)} per acre`, listed: l.listed ? `Listed ${fmtDate(l.listed)}` : null, listedOn: l.listed ?? null, acresN: l.acres,
      parcelHref: `${base}parcels/?q=${encodeURIComponent(parcel)}`,
    };
  }).sort((a, b) => PICK_ORDER[a.pick ?? 'none'] - PICK_ORDER[b.pick ?? 'none'] || a.perAcreN - b.perAcreN)
    .map((l, i) => ({ ...l, n: i + 1 }));
  const n = listings.length;
  const picks = listings.filter((l) => l.pick);
  const prices = picks.map((l) => l.priceN).sort((a, b) => a - b);
  const pickPrices = picks.length > 2 ? `${usd(prices[0])} to ${usd(prices.at(-1))}` : listNames(picks.map((l) => l.price));
  const summary = !n ? copy.empty
    : picks.length
      ? `${picks.length} starred pick${picks.length === 1 ? '' : 's'} (${pickPrices}) and ${n - picks.length} more on the watch list.`
      : `${n} lot${n === 1 ? '' : 's'} listed when we last checked, from ${listings[0].perAcre}.`;
  return {
    heading: copy.heading, intro: copy.intro, note: copy.note, summary,
    checked: fmtDay(copy.checked), checkedOn: copy.checked, searches: copy.searches, listings, mapHref: `${base}parcels/`,
  };
}

/** The land for sale list on its own (for the parcel lookup page), or null when the area data is missing. */
export function landForSaleList(base: string) {
  const areas = load('areas');
  return areas ? landForSale(base, areas.parcels, LAND_FOR_SALE, { parcels: load('parcels')?.parcels, drive: load('drive')?.parcels, nearby: nearbyOutlines() }) : null;
}

/** The homepage map layer for land for sale (drawn on top of the places, larger, picks ringed in gold). */
export const LAND_LAYER = { id: 'land', label: 'Land for sale, 3 to 20 acres', color: '#1f6b3a', darkColor: '#7fd69a' };

/**
 * Land for sale as points for the homepage map: each lot at its parcel's center (data/published/parcels.json `c`),
 * linked to its checklist and map on the parcel lookup page. A lot split from a bigger parcel, or one of several lots
 * on the same parcel, is marked approximate; lots that share a parcel are spread a little apart so each can be selected.
 * Lots whose parcel has no mapped center are left off.
 */
export function landForSaleGeo(lots: ReturnType<typeof landForSale>['listings'], centers: Record<string, { a?: number; c?: [number, number] }>, mapHref: string) {
  const perParcel = new Map<string, number>();
  for (const l of lots) perParcel.set(l.parcel, (perParcel.get(l.parcel) ?? 0) + 1);
  const seen = new Map<string, number>();
  return lots.flatMap((l) => {
    // An edge-county lot (#235) has no parcel: it sits at its parcel's middle when we know it, else at the listing's own pin, marked approximate.
    const p = l.pin ? { c: l.pin, a: undefined } : centers[l.parcel];
    if (!p?.c) return [];
    const k = seen.get(l.parcel) ?? 0;
    seen.set(l.parcel, k + 1);
    const shared = perParcel.get(l.parcel)! > 1;
    // About 250 m apart, around the parcel center, for lots that share one.
    const angle = (2 * Math.PI * k) / perParcel.get(l.parcel)!;
    const at: [number, number] = shared
      ? [+(p.c[0] + 0.0029 * Math.cos(angle)).toFixed(5), +(p.c[1] + 0.00225 * Math.sin(angle)).toFixed(5)]
      : p.c;
    const split = (!!l.pin && !l.onParcel) || shared || (p.a !== undefined && p.a > Number(l.acres.replace(/,/g, '')) * 1.15);
    return [{
      type: 'Feature' as const,
      properties: {
        id: `lot-${l.n}`, name: `${l.pick ? '★ ' : ''}${l.address}`, layer: LAND_LAYER.id, pick: l.pick ?? 'none',
        kind: `For sale: ${l.price}, ${l.acres} acres (${l.perAcre})${l.where ? `, ${l.where}` : ''}`,
        precision: split ? 'approximate' : 'exact', href: `${mapHref}?lot=${l.n}#lot-${l.n}`, external: false,
        linkText: 'Checklist and map', ar: 'west' as const,
      },
      geometry: { type: 'Point' as const, coordinates: at },
    }];
  });
}

/**
 * JSON-LD for the land for sale list (#223): an ItemList of RealEstateListing nodes, one per lot, each pointing at its
 * card on the page (`#lot-N`), placed at its parcel's center (parcels.json `c`) with a postal address, lot size and
 * list price. No `offers`: we describe other people's listings, we don't sell them (scripts/check-seo.mjs rejects
 * offers). `url` is the page's absolute URL. Null when there are no lots.
 */
export function landForSaleSchema(forSale: Pick<ReturnType<typeof landForSale>, 'heading' | 'listings' | 'checkedOn'>, url: string,
  centers: Record<string, { c?: [number, number] }> = {}) {
  if (!forSale.listings.length) return null;
  return {
    '@type': 'ItemList', '@id': `${url}#land-for-sale`, name: forSale.heading, numberOfItems: forSale.listings.length,
    itemListElement: forSale.listings.map((l) => {
      const c = l.pin ?? centers[l.parcel]?.c;
      return {
        '@type': 'ListItem', position: l.n,
        item: {
          '@type': 'RealEstateListing', '@id': `${url}#lot-${l.n}`, url: `${url}#lot-${l.n}`,
          name: `${l.address}: ${l.acres} acres for ${l.price}`,
          description: l.county
            ? `${l.acres} acres for sale at ${l.price} (${l.perAcre})${l.place ? ` near ${l.place}` : ''}, ${l.county}.`
            : `${l.acres} acres for sale at ${l.price} (${l.perAcre}), parcel ${l.parcel}, Madison County, Virginia${l.nearby ? ', just outside ZIP 22727' : ''}.`,
          ...(l.listedOn ? { datePosted: l.listedOn } : {}), dateModified: forSale.checkedOn,
          isBasedOn: { '@type': 'WebPage', url: l.url },
          about: {
            '@type': 'Place', name: l.address,
            address: { '@type': 'PostalAddress', streetAddress: l.address, addressRegion: 'VA', addressCountry: 'US',
              ...(l.county ? { ...(l.place ? { addressLocality: l.place } : {}), ...(l.zip ? { postalCode: l.zip } : {}) } : l.nearby ? {} : { addressLocality: 'Madison', postalCode: '22727' }) },
            ...(c ? { geo: { '@type': 'GeoCoordinates', longitude: c[0], latitude: c[1] } } : {}),
            containedInPlace: { '@type': 'AdministrativeArea', name: l.county ?? 'Madison County, Virginia' },
            additionalProperty: [
              { '@type': 'PropertyValue', name: 'Lot size', value: l.acresN, unitCode: 'ACR', unitText: 'acres' },
              { '@type': 'PropertyValue', name: 'List price', value: l.priceN, unitCode: 'USD', unitText: 'US dollars' },
              ...(l.county ? [] : [{ '@type': 'PropertyValue', propertyID: 'Madison County tax map ID', name: 'Parcel', value: l.parcel }]),
            ],
          },
        },
      };
    }),
  };
}
