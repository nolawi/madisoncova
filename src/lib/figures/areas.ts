// Figures for the focus area (ZIP 22727, west of the Town of Madison) from data/published/areas.json (issue #76).
// Pure: takes the snapshot and the sales, returns numbers. Wording lives in src/content/pitch.yaml and the loader.
import { pricePerAcre, type Sale } from './invest';

type AreaId = 'town' | 'west' | 'east' | 'other';
interface Cell { parcels: number; acres: number; parcels_100ac: number; acres_100ac: number; sales: number }
interface AreasSnapshot {
  meta: { bands: string[]; big_acres: number };
  sales: Record<string, { ar: AreaId }>;
  communities: Record<string, { ar: AreaId; mi: number }>;
  summary: Record<AreaId, { all: Cell; bands: Record<string, Cell> }>;
}

/** Minimum sales behind a price-per-acre figure before it is shown. */
const MIN_SALES = 5;

interface WestFigures {
  parcels: number; acres: number;
  /** Farthest band that holds any west-of-town parcel, e.g. "5-10". */
  farthest: string;
  /** Share of west-of-town acres within the first band (e.g. within 5 miles), 0-100. */
  nearShare: number; nearBand: string;
  big: { parcels: number; acres: number; share: number; min: number };
  /** Median price per acre for 25+ acre sales, west of town and in the rest of the county (town and rest of 22727 included). */
  perAcre: { west: number; westN: number; rest: number | null; restN: number } | null;
  /** Communities west of town, nearest first. */
  communities: string[];
}

export function westFigures(areas: AreasSnapshot, txs: (Sale & { id: string })[]): WestFigures | null {
  const w = areas.summary.west;
  if (!w || w.all.parcels === 0) return null;
  const bands = areas.meta.bands;
  const farthest = [...bands].reverse().find((b) => (w.bands[b]?.parcels ?? 0) > 0) ?? bands[0];
  const near = w.bands[bands[0]]?.acres ?? 0;
  const big25 = (ts: Sale[]) => pricePerAcre(ts).find((b) => b.min === 25);
  const west = big25(txs.filter((t) => areas.sales[t.id]?.ar === 'west'));
  const rest = big25(txs.filter((t) => areas.sales[t.id] && areas.sales[t.id].ar !== 'west'));
  return {
    parcels: w.all.parcels, acres: w.all.acres, farthest,
    nearShare: w.all.acres ? Math.round((near / w.all.acres) * 100) : 0, nearBand: bands[0],
    big: { parcels: w.all.parcels_100ac, acres: w.all.acres_100ac, share: w.all.acres ? Math.round((w.all.acres_100ac / w.all.acres) * 100) : 0, min: areas.meta.big_acres },
    perAcre: west?.median && west.n >= MIN_SALES
      ? { west: west.median, westN: west.n, rest: rest?.median && rest.n >= MIN_SALES ? rest.median : null, restN: rest?.n ?? 0 }
      : null,
    communities: Object.entries(areas.communities).filter(([n, c]) => c.ar === 'west' && !/\(historical\)/.test(n))
      .sort((a, b) => a[1].mi - b[1].mi).map(([n]) => n),
  };
}

/** Upper edge of a band label in miles ("5-10" -> 10, "0-5" -> 5), or null for an open band ("10+"). */
export const bandMax = (label: string): number | null => (/^\d+(\.\d+)?-(\d+(\.\d+)?)$/.test(label) ? Number(label.split('-')[1]) : null);
