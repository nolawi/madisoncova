// Figures for the focus area (ZIP 22727, west of the Town of Madison) from data/published/areas.json (issue #76).
// Pure: takes the snapshot and the sales, returns numbers. Wording lives in src/content/pitch.yaml and the loader.
import { pricePerAcre, type Sale } from './invest';
import { totals, type Transaction } from './sales';

type AreaId = 'town' | 'west' | 'east' | 'other';
interface Cell { parcels: number; acres: number; parcels_100ac: number; acres_100ac: number; sales: number }
interface AreasSnapshot {
  meta: { bands: string[]; big_acres: number };
  sales: Record<string, { ar: AreaId; b?: string }>;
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

interface DriveSnapshot {
  meta: { bands: string[] };
  communities: Record<string, { min: number; mi: number }>;
  summary: Record<AreaId, Record<string, { parcels: number; acres: number }>>;
}

/**
 * Estimated drive time west of town (issue #78): the share of west-of-town acres within `within` minutes of the
 * town (bands that end at or below it), and each west-of-town community's minutes, road miles and straight miles.
 */
export function driveFigures(drive: DriveSnapshot, areas: Pick<AreasSnapshot, 'communities'>, within = 15) {
  const west = drive.summary.west ?? {};
  const total = Object.values(west).reduce((n, b) => n + b.acres, 0);
  const near = Object.entries(west).filter(([b]) => { const m = bandMax(b); return m !== null && m <= within; })
    .reduce((n, [, b]) => n + b.acres, 0);
  const communities = Object.entries(areas.communities)
    .filter(([n, c]) => c.ar === 'west' && drive.communities[n] && !/\(historical\)/.test(n))
    .map(([name, c]) => ({ name, minutes: Math.round(drive.communities[name].min), roadMiles: drive.communities[name].mi, miles: c.mi }))
    .sort((a, b) => a.minutes - b.minutes || a.name.localeCompare(b.name));
  return { within, share: total ? Math.round((near / total) * 100) : null, acres: near, total, communities };
}

/** Minimum sales behind a per-area median before it is shown (fewer show as "too few"). */
const MIN_AREA_SALES = 5;

/**
 * Verified sales by area inside the focus ZIP (issue #82): count, median price, and median price per acre by
 * acreage band, for the town, west of town and the rest of the ZIP, plus the ZIP as a whole. Medians from fewer
 * than MIN_AREA_SALES sales are null.
 */
export function zipSalesByArea(areas: Pick<AreasSnapshot, 'sales'> & { meta: { areas: { id: AreaId; name: string }[] } }, txs: Transaction[]) {
  const ids: AreaId[] = ['west', 'town', 'east'];
  const row = (name: string, ts: Transaction[]) => {
    const t = totals(ts);
    const acre = pricePerAcre(ts);
    const band = (min: number) => { const b = acre.find((x) => x.min === min); return b && b.n >= MIN_AREA_SALES ? { median: b.median, n: b.n } : { median: null, n: b?.n ?? 0 }; };
    return { name, count: t.count, median: t.count >= MIN_AREA_SALES ? t.median : null, small: band(0), mid: band(5), big: band(25) };
  };
  const inArea = (id: AreaId) => txs.filter((t) => areas.sales[t.id]?.ar === id);
  const rows = ids.map((id) => ({ id, ...row(areas.meta.areas.find((a) => a.id === id)?.name ?? id, inArea(id)) }));
  const zip = row('All of ZIP 22727', txs.filter((t) => ids.includes(areas.sales[t.id]?.ar)));
  return { rows, zip, minSales: MIN_AREA_SALES };
}

/**
 * "What being near town is worth" in the downtown section: median price per acre inside the focus ZIP for lots
 * under 5 acres and 5 to 25 acres, by estimated drive time to the town center and by
 * side of town (west, east). Medians from fewer than MIN_AREA_SALES sales are null.
 */
export function nearTownPerAcre(
  areas: { sales: Record<string, { ar: AreaId; p: string }> },
  txs: (Sale & { id: string })[],
  drive: { meta: { bands: string[] }; parcels: Record<string, { min: number }> },
) {
  const zip: AreaId[] = ['town', 'west', 'east'];
  const inZip = txs.filter((t) => zip.includes(areas.sales[t.id]?.ar));
  const row = (label: string, ts: Sale[]) => {
    const acre = pricePerAcre(ts);
    const band = (min: number) => { const b = acre.find((x) => x.min === min); return { median: b && b.n >= MIN_AREA_SALES ? b.median : null, n: b?.n ?? 0 }; };
    return { label, small: band(0), mid: band(5) };
  };
  const bands = drive.meta.bands.map((band) => {
    const hi = bandMax(band);
    const lo = Number(band.split(/[-+]/)[0]);
    const label = hi === null ? `${lo} minutes or more` : lo === 0 ? `Under ${hi} minutes` : `${lo} to under ${hi} minutes`;
    return row(label, inZip.filter((t) => {
      const minutes = drive.parcels[areas.sales[t.id].p]?.min;
      return minutes !== undefined && minutes >= lo && (hi === null || minutes < hi);
    }));
  });
  const sides = (['west', 'east'] as const).map((ar) => row(ar === 'west' ? 'Toward the Blue Ridge' : 'Rest of 22727', inZip.filter((t) => areas.sales[t.id]?.ar === ar)));
  return { bands, sides, minSales: MIN_AREA_SALES };
}

type Ring = [number, number][];
export type Geometry = { type: 'Polygon'; coordinates: Ring[] } | { type: 'MultiPolygon'; coordinates: Ring[][] };

const polygons = (g: Geometry): Ring[][] => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates);

/** Bounding box [west, south, east, north] of a polygon or multipolygon, rounded out to 3 decimals. */
export function bbox(g: Geometry): [number, number, number, number] {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const poly of polygons(g)) for (const [x, y] of poly[0]) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); }
  const lo = (v: number) => Math.floor(v * 1000) / 1000, hi = (v: number) => Math.ceil(v * 1000) / 1000;
  return [lo(w), lo(s), hi(e), hi(n)];
}

function inRing(ring: Ring, x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Whether a point is inside a polygon or multipolygon (holes respected). */
export function contains(g: Geometry, lon: number, lat: number): boolean {
  return polygons(g).some((poly) => inRing(poly[0], lon, lat) && !poly.slice(1).some((h) => inRing(h, lon, lat)));
}

/**
 * The area of a point, by the same rule the pipeline uses for parcels (pipeline/areas.py): inside the town limits is
 * "town"; inside ZIP 22727 and west of the town's center is "west"; the rest of the ZIP is "east"; anything else "other".
 */
export function areaOf(outlines: { zip: Geometry; town: Geometry; centerLon: number }, lon: number, lat: number): AreaId {
  if (contains(outlines.town, lon, lat)) return 'town';
  if (!contains(outlines.zip, lon, lat)) return 'other';
  return lon < outlines.centerLon ? 'west' : 'east';
}
