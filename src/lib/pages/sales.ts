// The sales page and its map: every verified sale, the default table order, totals and the sold-parcel outlines.
import { load, loadGeo } from '../data';
import { TOP_SALES } from '../data/manual';
import { source } from '../site/sources';
import { mapFocus, parkKey } from './maps';
import { acres, fmtDate, fmtN, listNames, monthYear, usd } from '../figures/format';
import { soldByMonth } from '../figures/closed-sales';
import { apply, DEFAULT_FILTERS, instrumentKey, pricePerAcre, topSales, totals } from '../figures/sales';

/** Plain-language notes for the data-quality flags the pipeline sets on a sale. */
const FLAG_TEXT: Record<string, string> = {
  missing_instrument: 'No instrument number: grouping uncertain',
  price_mismatch: 'Parcel rows list different prices',
  date_mismatch: 'Parcel rows list different dates',
  invalid_date: 'Date could not be read',
  instrument_year_differs: 'Recorded in a different year than the sale date',
  duplicate_parcel: 'Duplicate parcel row removed',
  acreage_incomplete: 'Some parcels have no acreage',
  missing_price: 'Price missing',
};

/** Minimum share of sales matched to a parcel outline before the map is shown. Below this the table alone is authoritative. */
const MAP_MIN_JOIN_RATE = 0.9;

export function salesData(base: string) {
  const sales = load('sales');
  const txs = sales ? apply(sales.transactions, DEFAULT_FILTERS) : [];
  const t = totals(txs);
  const span = sales ? `${fmtDate(sales.meta.data_from)} to ${fmtDate(sales.meta.data_through)}` : '';
  const tags = load('areas');
  const focus = mapFocus();
  return {
    sales,
    span,
    /** Every sale with its area tag, for the table script's area filter (#143). */
    tagged: (sales?.transactions ?? []).map((x) => ({ ...x, ar: tags?.sales[x.id]?.ar ?? null })),
    unclassified: fmtN(txs.filter((x) => x.land_use !== 'vacant' && x.land_use !== 'improved').length),
    areaNames: focus && tags ? { zip: focus.zip, west: focus.names.west } : null,
    top: topSaleCards(base),
    totals: { count: t.count, parcels: t.parcels, total: usd(t.total), median: usd(t.median) },
    years: [...new Set(txs.map((x) => x.year).filter((y): y is number => !!y))].sort(),
    perYear: Object.entries(sales?.meta.summary.transactions_by_year ?? {}).map(([y, n]) => `${y}: ${n}`).join(', '),
    description: sales
      ? `Search ${t.count} verified sales in Madison County, Virginia from ${span}: price, date, acreage and parcel ID, from county reassessment records.`
      : 'Verified home and land sales in Madison County, Virginia from county reassessment records.',
    rows: txs.map((x) => ({
      id: x.id, date: fmtDate(x.date), price: usd(x.price), perAcre: pricePerAcre(x), acres: acres(x.total_acreage, x.acreage_complete), hasAcres: x.total_acreage !== null, count: x.parcel_count,
      parcels: x.parcels.map((p) => ({ id: p.map_id, href: `${base}parcels/?q=${encodeURIComponent(p.map_id)}`, acres: x.parcel_count > 1 ? p.acreage : null })),
      instrument: x.instrument ? `${x.instrument.year} #${x.instrument.number}` : null,
      flags: x.flags.map((f) => ({ text: FLAG_TEXT[f] ?? f, warn: f !== 'acreage_incomplete' })),
    })),
  };
}

/** County totals for the years after the individual sales list ends, oldest first, or null when there are none. */
export function recentCounts(base: string) {
  const data = load('closed_sales');
  const ends = load('sales')?.meta.data_through;
  if (!data || !ends) return null;
  const years = (soldByMonth(data)?.years ?? []).filter((y) => y.year > ends.slice(0, 4)).reverse();
  if (!years.length) return null;
  return {
    title: listNames(years.map((y) => y.year)),
    years: years.map((y) => ({ sold: y.sold, label: y.through ? `${y.year}, through ${monthYear(y.through).split(' ')[0]}` : y.year })),
    listEnds: fmtDate(ends),
    href: `${base}market/#sold-h`,
    meta: data.meta,
  };
}

/** One "Highest sales" card: the sale, its parcels and a Zillow link (the property's page when known). */
export interface TopSaleCard {
  price: string; date: string; acres: string; marked: boolean; instrument: string | null;
  parcels: { id: string; href: string }[]; zillow: { href: string; label: string };
  /** Set for a sale added by hand in data/manual/top-sales.yaml (not in the county's verified list). */
  source: { name: string; url: string } | null;
}

/** The highest verified sales as cards, for /sales/ and the homepage. `n` defaults to data/manual/top-sales.yaml. */
export function topSaleCards(base: string, n = TOP_SALES.count): { cards: TopSaleCard[]; highlight: string } {
  const sales = load('sales');
  const sold = source('zillowSold');
  const parcelLinks = (ids: string[]) => ids.map((id) => ({ id, href: `${base}parcels/?q=${encodeURIComponent(id)}` }));
  const zillow = (own?: string) => (own ? { href: own, label: 'This property on Zillow' } : { href: sold.url, label: 'Sold homes on Zillow' });
  const county = topSales(sales?.transactions ?? [], n).map((t) => {
    const key = instrumentKey(t);
    return {
      sort: [t.price ?? 0, t.date ?? ''] as const,
      card: {
        price: usd(t.price), date: fmtDate(t.date), acres: acres(t.total_acreage, t.acreage_complete),
        marked: (t.price ?? 0) >= TOP_SALES.highlight, instrument: t.instrument ? `${t.instrument.year} #${t.instrument.number}` : null,
        parcels: parcelLinks(t.parcels.map((p) => p.map_id)), zillow: zillow(key ? TOP_SALES.zillow[key] : undefined), source: null,
      },
    };
  });
  const added = TOP_SALES.extra.map((x) => ({
    sort: [x.price, x.date] as const,
    card: {
      price: usd(x.price), date: fmtDate(x.date), acres: x.acres === undefined ? 'Unknown' : acres(x.acres),
      marked: x.price >= TOP_SALES.highlight, instrument: null, parcels: parcelLinks(x.parcels), zillow: zillow(x.zillow), source: x.source,
    },
  }));
  const cards = [...county, ...added]
    .sort((a, b) => b.sort[0] - a.sort[0] || b.sort[1].localeCompare(a.sort[1]))
    .slice(0, n).map((x) => x.card);
  return { cards, highlight: `$${+(TOP_SALES.highlight / 1e6).toFixed(1)}M` };
}

/** Outlines of the sold parcels, each tagged with its sale, when enough sales match a parcel. */
export function salesMapData() {
  const sales = load('sales');
  const parcels = load('parcels');
  const join = parcels?.meta.sales_join;
  const unmatched = parcels?.meta.sales_unmatched ?? [];
  const attribution = parcels?.meta.attribution ?? '';
  if (!sales || !join || join.rate < MAP_MIN_JOIN_RATE) return { geo: null, join, unmatched, attribution, focus: null, park: parkKey() };
  const byParcel = new Map<string, string[]>();
  for (const sale of sales.transactions) {
    for (const parcel of sale.parcels) {
      const ids = byParcel.get(parcel.map_id) ?? [];
      ids.push(sale.id);
      byParcel.set(parcel.map_id, ids);
    }
  }
  // Each sold parcel carries its sale's area (#143) so the map colors west of town, the rest of 22727 and outside.
  const tags = load('areas')?.sales ?? {};
  const features = (loadGeo('parcels')?.features ?? []).flatMap((f) =>
    (byParcel.get(f.properties.id) ?? []).map((tx) => ({ ...f, properties: { ...f.properties, tx, ar: tags[tx]?.ar ?? 'other' } })));
  const focus = mapFocus();
  const count = (ids: string[]) => new Set(features.filter((f) => ids.includes(f.properties.ar)).map((f) => f.properties.tx)).size;
  const legend = focus ? [
    { id: 'west', label: `${focus.names.west}, ZIP ${focus.zip}`, n: count(['west']) },
    { id: 'zip', label: `${focus.names.town} and the ${focus.names.east.toLowerCase()}`, n: count(['town', 'east']) },
    { id: 'other', label: `Outside ZIP ${focus.zip}`, n: count(['other']) },
  ] : [];
  return {
    geo: { type: 'FeatureCollection' as const, features }, join, unmatched, attribution, park: parkKey(),
    focus: focus ? { bounds: focus.bounds.join(','), legend: focus.legend, areas: legend } : null,
  };
}
