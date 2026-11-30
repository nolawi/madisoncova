// The sales page and its map: every verified sale, the default table order, totals and the sold-parcel outlines.
import { load, loadGeo } from '../data';
import { TOP_SALES } from '../data/manual';
import { source } from '../site/sources';
import { acres, fmtDate, usd } from '../figures/format';
import { apply, DEFAULT_FILTERS, instrumentKey, topSales, totals } from '../figures/sales';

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
  return {
    sales,
    span,
    top: topSaleCards(base),
    totals: { count: t.count, parcels: t.parcels, total: usd(t.total), median: usd(t.median) },
    years: [...new Set(txs.map((x) => x.year).filter((y): y is number => !!y))].sort(),
    perYear: Object.entries(sales?.meta.summary.transactions_by_year ?? {}).map(([y, n]) => `${y}: ${n}`).join(', '),
    description: sales
      ? `Search ${t.count} verified sales in Madison County, Virginia from ${span}: price, date, acreage and parcel ID, from county reassessment records.`
      : 'Verified home and land sales in Madison County, Virginia from county reassessment records.',
    rows: txs.map((x) => ({
      id: x.id, date: fmtDate(x.date), price: usd(x.price), acres: acres(x.total_acreage, x.acreage_complete), hasAcres: x.total_acreage !== null, count: x.parcel_count,
      parcels: x.parcels.map((p) => ({ id: p.map_id, href: `${base}parcels/?q=${encodeURIComponent(p.map_id)}`, acres: x.parcel_count > 1 ? p.acreage : null })),
      instrument: x.instrument ? `${x.instrument.year} #${x.instrument.number}` : null,
      flags: x.flags.map((f) => ({ text: FLAG_TEXT[f] ?? f, warn: f !== 'acreage_incomplete' })),
    })),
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
  if (!sales || !join || join.rate < MAP_MIN_JOIN_RATE) return { geo: null, join, unmatched, attribution };
  const owner = new Map<string, string>();
  for (const t of sales.transactions) for (const p of t.parcels) owner.set(p.map_id, t.id);
  const features = (loadGeo('parcels')?.features ?? []).filter((f) => owner.has(f.properties.id))
    .map((f) => ({ ...f, properties: { ...f.properties, tx: owner.get(f.properties.id) } }));
  return { geo: { type: 'FeatureCollection' as const, features }, join, unmatched, attribution };
}
