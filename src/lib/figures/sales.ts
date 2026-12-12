// Pure filter/sort logic for the sales table. Shared by the browser script and unit tests.

import type { Transaction } from '../data/schemas';

export type { Transaction };

/** Area filter (#143): every sale, ZIP 22727 (town, west and east of it) or west of town only. */
type AreaFilter = '' | 'zip' | 'west';
/** A sale with its area tag from data/published/areas.json, as embedded on the sales page. */
type Tagged = Transaction & { ar?: string };
const SALE_TYPES = { land: 'vacant', homes: 'improved' } as const;
type SaleType = '' | keyof typeof SALE_TYPES;

export function pricePerAcre(t: Transaction): number | null {
  const acres = t.total_acreage;
  return t.acreage_complete && acres !== null && acres > 0 && t.price !== null ? t.price / acres : null;
}

export interface SalesFilters {
  minPrice: number | null;
  maxPrice: number | null;
  year: number | null;
  minAcres: number | null;
  maxAcres: number | null;
  parcel: string;
  area: AreaFilter;
  type: SaleType;
  sort: SortKey;
  dir: 'asc' | 'desc';
}

export type SortKey = 'date' | 'price' | 'acres' | 'parcels';
const SORT_KEYS: SortKey[] = ['date', 'price', 'acres', 'parcels'];

export const DEFAULT_FILTERS: SalesFilters = {
  minPrice: null, maxPrice: null, year: null, minAcres: null, maxAcres: null,
  parcel: '', area: '', type: '', sort: 'date', dir: 'desc',
};

/** How many of the filters kept under "More filters" (year, price and acreage) are set. */
export function activeFilterCount(f: SalesFilters): number {
  return [f.year, f.minPrice, f.maxPrice, f.minAcres, f.maxAcres].filter((v) => v !== null).length;
}

function num(v: string | null): number | null {
  if (v === null || v.trim() === '') return null;
  const n = Number(v.replace(/[$,\s]/g, ''));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export function normalizeParcelQuery(q: string): string {
  return q.toUpperCase().replace(/[\s.]+/g, '').replace(/_/g, '-');
}

export function parseFilters(params: URLSearchParams): SalesFilters {
  const sort = params.get('sort') as SortKey | null;
  const year = num(params.get('year'));
  const type = params.get('type');
  return {
    minPrice: num(params.get('minPrice')),
    maxPrice: num(params.get('maxPrice')),
    year: year !== null && Number.isInteger(year) ? year : null,
    minAcres: num(params.get('minAcres')),
    maxAcres: num(params.get('maxAcres')),
    parcel: (params.get('parcel') ?? '').slice(0, 40),
    area: params.get('area') === 'zip' || params.get('area') === 'west' ? (params.get('area') as AreaFilter) : '',
    type: type === 'land' || type === 'homes' ? type : '',
    sort: sort && SORT_KEYS.includes(sort) ? sort : 'date',
    dir: params.get('dir') === 'asc' ? 'asc' : 'desc',
  };
}

export function serializeFilters(f: SalesFilters): string {
  const p = new URLSearchParams();
  if (f.minPrice !== null) p.set('minPrice', String(f.minPrice));
  if (f.maxPrice !== null) p.set('maxPrice', String(f.maxPrice));
  if (f.year !== null) p.set('year', String(f.year));
  if (f.minAcres !== null) p.set('minAcres', String(f.minAcres));
  if (f.maxAcres !== null) p.set('maxAcres', String(f.maxAcres));
  if (f.parcel.trim()) p.set('parcel', f.parcel.trim());
  if (f.area) p.set('area', f.area);
  if (f.type) p.set('type', f.type);
  if (f.sort !== 'date') p.set('sort', f.sort);
  if (f.dir !== 'desc') p.set('dir', f.dir);
  return p.toString();
}

/** Acreage filters only match sales whose combined acreage is known. */
export function matches(t: Tagged, f: SalesFilters): boolean {
  if (f.type && t.land_use !== SALE_TYPES[f.type]) return false;
  if (f.area === 'west' && t.ar !== 'west') return false;
  if (f.area === 'zip' && !['town', 'west', 'east'].includes(t.ar ?? '')) return false;
  if (f.minPrice !== null && (t.price === null || t.price < f.minPrice)) return false;
  if (f.maxPrice !== null && (t.price === null || t.price > f.maxPrice)) return false;
  if (f.year !== null && t.year !== f.year) return false;
  if (f.minAcres !== null || f.maxAcres !== null) {
    if (!t.acreage_complete || t.total_acreage === null) return false;
    if (f.minAcres !== null && t.total_acreage < f.minAcres) return false;
    if (f.maxAcres !== null && t.total_acreage > f.maxAcres) return false;
  }
  const q = normalizeParcelQuery(f.parcel);
  if (q && !t.parcels.some((p) => p.map_id.includes(q))) return false;
  return true;
}

function sortValue(t: Transaction, k: SortKey): number | string {
  switch (k) {
    case 'price': return t.price ?? -1;
    case 'acres': return t.total_acreage ?? -1;
    case 'parcels': return t.parcel_count;
    default: return t.date ?? '';
  }
}

export function apply(txs: Transaction[], f: SalesFilters): Transaction[] {
  const out = txs.filter((t) => matches(t, f));
  const sign = f.dir === 'asc' ? 1 : -1;
  out.sort((a, b) => {
    const va = sortValue(a, f.sort);
    const vb = sortValue(b, f.sort);
    if (va < vb) return -1 * sign;
    if (va > vb) return 1 * sign;
    return a.id < b.id ? -1 : 1;
  });
  return out;
}

interface Totals { count: number; parcels: number; total: number; median: number | null }

/** The n highest-priced sales, highest first; ties go to the later sale. */
export function topSales(txs: Transaction[], n: number): Transaction[] {
  return txs.filter((t) => t.price !== null)
    .sort((a, b) => b.price! - a.price! || (b.date ?? '').localeCompare(a.date ?? ''))
    .slice(0, n);
}

/** Deed instrument as "YEAR-NUMBER", the key used for hand-kept links; null without one. */
export const instrumentKey = (t: Transaction): string | null => (t.instrument ? `${t.instrument.year}-${t.instrument.number}` : null);

export function totals(txs: Transaction[]): Totals {
  const prices = txs.map((t) => t.price).filter((p): p is number => p !== null).sort((a, b) => a - b);
  const mid = prices.length >> 1;
  const median = prices.length === 0 ? null
    : prices.length % 2 ? prices[mid] : Math.round((prices[mid - 1] + prices[mid]) / 2);
  return {
    count: txs.length,
    parcels: txs.reduce((s, t) => s + t.parcel_count, 0),
    total: prices.reduce((s, p) => s + p, 0),
    median,
  };
}

