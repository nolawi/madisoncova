// The sales page and its map: every verified sale, the default table order, totals and the sold-parcel outlines.
import { load, loadGeo } from '../data';
import { acres, fmtDate, usd } from '../figures/format';
import { apply, DEFAULT_FILTERS, totals } from '../figures/sales';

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
