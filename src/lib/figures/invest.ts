// Figures for the "Why Madison County" pitch and the market page: price per acre, value and growth rank among
// neighbors, tax bills, distances and the metro comparison. Pure functions so tests can import them.
import type { CompareData } from '../data/manual';
import type { CompareRow } from './compare';

export interface Sale { date: string | null; price: number | null; total_acreage: number | null; acreage_complete: boolean; uncertain: boolean; flags: string[] }
interface AcreBand { label: string; min: number; max: number; n: number; median: number | null }

const median = (v: number[]): number | null => {
  if (!v.length) return null;
  const s = [...v].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Sales usable for a price per acre: dated, priced, complete acreage, not flagged or uncertain. */
const perAcreSales = (txs: Sale[]) =>
  txs.filter((t) => t.date && t.price && t.total_acreage && t.acreage_complete && !t.uncertain && !t.flags.length);

/** Median sale price per acre by parcel size. Prices include any buildings on the land. */
export function pricePerAcre(txs: Sale[]): AcreBand[] {
  const ok = perAcreSales(txs);
  return [
    { label: 'under 5 acres', min: 0, max: 5 },
    { label: '5 to 25 acres', min: 5, max: 25 },
    { label: '25 acres or more', min: 25, max: Infinity },
  ].map((b) => {
    const v = ok.filter((t) => t.total_acreage! >= b.min && t.total_acreage! < b.max).map((t) => t.price! / t.total_acreage!);
    return { ...b, n: v.length, median: median(v) };
  });
}

interface ValueGap { focus: CompareRow; higher: CompareRow[]; lower: CompareRow[] }

/** Where the focus county's typical home value sits among its neighbors. */
export function valueGap(rows: CompareRow[], focus: string): ValueGap | null {
  const me = rows.find((r) => r.k === focus);
  if (!me) return null;
  return {
    focus: me,
    higher: rows.filter((r) => r.k !== focus && r.t.latest_value > me.t.latest_value),
    lower: rows.filter((r) => r.k !== focus && r.t.latest_value <= me.t.latest_value),
  };
}

/** 1-based rank of the focus county by 10-year % change in typical home value (1 = fastest), with the count. */
export function growthRank(rows: CompareRow[], focus: string): { rank: number; of: number; pct: number } | null {
  const me = rows.find((r) => r.k === focus);
  const pct = me?.t.change_10y?.pct;
  if (typeof pct !== 'number') return null;
  const ranked = rows.filter((r) => typeof r.t.change_10y?.pct === 'number');
  return { rank: 1 + ranked.filter((r) => r.t.change_10y.pct > pct).length, of: ranked.length, pct };
}

// Taxes, distances and the metro comparison (data/manual/compare.yaml, data/published/market_metro.json).

interface TaxRow { k: string; name: string; rate: number; value?: number; bill?: number }

/**
 * Tax rate per county, lowest first, with the yearly bill on that county's typical home value
 * (nominal rate × value; actual bills depend on the assessment and any relief programs).
 */
export function taxRows(rates: Record<string, number>, rows: CompareRow[]): TaxRow[] {
  const byK = new Map(rows.map((r) => [r.k, r]));
  return Object.entries(rates).map(([k, rate]) => {
    const r = byK.get(k), value = r?.t.latest_value as number | undefined;
    return { k, name: r?.name ?? k, rate, value, bill: value ? Math.round((value * rate) / 100) : undefined };
  }).sort((a, b) => a.rate - b.rate);
}

/** The home county's newest rate, the year before it, and the yearly bill on the example lot (#145). */
export function homeTax({ rates, example }: Pick<CompareData['home_tax'], 'rates' | 'example'>) {
  const years = Object.keys(rates).map(Number).sort((a, b) => a - b).map((year) => ({ year, rate: rates[year] }));
  const now = years.at(-1)!;
  return { now, before: years.at(-2)!, example, bill: Math.round((example * now.rate) / 100) };
}

/** Great-circle distance in miles, rounded. */
export function miles(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * 3958.8 * Math.asin(Math.sqrt(h)));
}

export const distances = (d: CompareData['distances']) =>
  d.to.map((p) => ({ name: p.name, miles: miles(d.from, p) })).sort((a, b) => a.miles - b.miles);

interface MetroRow { name: string; value: number; month: string; diff: number }

/** Metro typical home values against the county's, largest gap first (diff = metro − county). */
export function metroRows(metro: any, county: number): MetroRow[] {
  return Object.values<any>(metro?.series ?? {})
    .filter((s) => s.available && s.trailing?.latest_value)
    .map((s) => ({ name: `${s.region} metro`, value: s.trailing.latest_value, month: s.trailing.latest_month, diff: s.trailing.latest_value - county }))
    .sort((a, b) => b.diff - a.diff);
}
