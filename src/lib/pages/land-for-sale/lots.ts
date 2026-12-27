// "Land for sale now: 3 to 20 acres" (src/content/land-for-sale.yaml): the lots, placed and priced per acre, picks first.
// Shown on the homepage and the parcel lookup page. checklist.ts, history.ts, map.ts and schema.ts hold the other parts.
import { load, loadGeo, regionCounties } from '../../data';
import { contains, type Geometry } from '../../figures/areas';
import { fmtDate, fmtDay, listNames, usd, usdRound } from '../../figures/format';
import { LAND_FOR_SALE } from '../../site/land-for-sale';
import { lotChecklist } from './checklist';
import { priceHistory } from './history';

type ForSaleCopy = typeof LAND_FOR_SALE;

/** County data for a lot's parcel: mapped acreage and flood flags (parcels.json), estimated drive to town (drive.json). */
interface CountyData {
  parcels?: Record<string, { a?: number; f?: string[]; fs?: number }>;
  drive?: Record<string, { min?: number }>;
  /** The `nearby` area outlines over the county line by county FIPS (areas.geojson): a pin lot must sit inside one. */
  nearby?: Record<string, NearbyArea[]>;
}

interface NearbyArea { zip: string; outline: Geometry }

/** The `nearby` area outlines (areas.geojson) by county FIPS, each with its ZIP. */
export function nearbyOutlines(): Record<string, NearbyArea[]> {
  const out: Record<string, NearbyArea[]> = {};
  for (const f of loadGeo('areas')?.features ?? []) {
    if (f.properties.layer === 'nearby') (out[String(f.properties.county)] ??= []).push({ zip: String(f.properties.zip), outline: f.geometry as Geometry });
  }
  return out;
}

/** Picks first (the top pick, then starred), then the watch list; each group cheapest per acre first. */
const PICK_ORDER = { top: 0, star: 1, none: 2 } as const;

/**
 * "Land for sale now: 3 to 20 acres": the lots entered by hand in src/content/land-for-sale.yaml, cheapest per acre
 * first, each with its price per acre and a parcel lookup link. Throws when a lot's parcel is not in
 * data/published/areas.json or is not toward the Blue Ridge (or, for a lot marked `nearby`, not just outside ZIP 22727),
 * so a lot in the wrong place fails the build.
 */
export function landForSale(base: string, tags: Record<string, { ar: string }>, copy: ForSaleCopy = LAND_FOR_SALE, county: CountyData = {}) {
  const region = regionCounties();
  const listings = copy.listings.map((l, i) => {
    const edge = l.county && l.county !== region[0].fips ? region.find((c) => c.fips === l.county) ?? null : null;
    let parcel: string;
    let zip: string | null = null;
    if (edge) {
      // A lot in an edge county sits at the listing's map pin: it must be outside Madison County.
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
    const checklist = lotChecklist(l, parcel, p, edge);
    // Visitors look for the area, not the county: "Near Sperryville, over the county line".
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
