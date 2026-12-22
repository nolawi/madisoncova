// What new homes cost to build, as declared on building permits (data/published/permits.json): per home, pooled over
// years, in today's building costs and against other counties. Counts are in permits.ts. Pure functions.
import type { Point } from './charts';
import { housesImputed, type HouseYear, type PermitYear } from './permits';

/** One year's declared construction cost per new home, or null without a value. */
export const costPerHome = (y: PermitYear) => (y.value_total && y.units_total ? y.value_total / y.units_total : null);

/** How far (as a ratio either way) a year's cost per home may sit from its neighbours before it counts as an outlier. */
const OUTLIER_RATIO = 2.5;

/**
 * Years whose cost per home looks booked in the wrong year: more than OUTLIER_RATIO times above or below the median
 * of up to two reported years on each side (Census BPS 2011 and 2012 in Madison: $16k, then $735k a home).
 */
export function costOutliers(years: PermitYear[]): Set<number> {
  const ys = [...years].sort((a, b) => a.year - b.year);
  const out = new Set<number>();
  ys.forEach((y, i) => {
    const c = costPerHome(y);
    if (c === null) return;
    const near = [...ys.slice(Math.max(0, i - 2), i), ...ys.slice(i + 1, i + 3)]
      .filter((n) => !n.imputed).map(costPerHome).filter((v): v is number => v !== null).sort((a, b) => a - b);
    if (near.length < 2) return;
    const m = near.length % 2 ? near[(near.length - 1) / 2] : (near[near.length / 2 - 1] + near[near.length / 2]) / 2;
    if (c > m * OUTLIER_RATIO || c < m / OUTLIER_RATIO) out.add(y.year);
  });
  return out;
}

/**
 * Cost per home by year for charts: imputed years flagged (the Census repeats a figure), outlier years left as gaps
 * with a note (no flag: the shared "outlier" flag means drawn as reported), so a misbooked value never shows as a spike.
 */
export function costPoints(years: PermitYear[], from = 0): Point[] {
  const bad = costOutliers(years);
  return [...years].filter((y) => y.year >= from).sort((a, b) => a.year - b.year).map((y) => {
    const c = costPerHome(y);
    if (bad.has(y.year)) return { x: y.year, v: null, note: `left out: ${c === null ? 'no value' : `$${Math.round(c).toLocaleString('en-US')} a home`}, likely booked in the wrong year` };
    return { x: y.year, v: c === null ? null : Math.round(c), flag: y.imputed ? ('imputed' as const) : undefined };
  });
}

/** The years a steady average may use: reported (not imputed), with a value, not an outlier. */
export function cleanYears<T extends PermitYear>(years: T[]): T[] {
  const bad = costOutliers(years);
  return [...years].filter((y) => !y.imputed && !bad.has(y.year) && costPerHome(y) !== null).sort((a, b) => a.year - b.year);
}

/** Total value over total homes for a run of years (a homes-weighted average), with the span and count. */
export function pooledCost(ys: PermitYear[]) {
  if (!ys.length) return null;
  const units = ys.reduce((s, y) => s + y.units_total, 0);
  const value = ys.reduce((s, y) => s + (y.value_total ?? 0), 0);
  return { from: ys[0].year, to: ys.at(-1)!.year, years: ys.map((y) => y.year), units, cost: value / units };
}

/**
 * The steadier figure for the homepage: cost per home pooled over the latest `n` clean years, against the `n`
 * clean years ending at `baseTo` (or earlier). Single years swing with a few dozen homes; pooled years do not.
 */
export function costTrend(years: PermitYear[], n = 3, baseTo = 2018) {
  const clean = cleanYears(years);
  const recent = pooledCost(clean.slice(-n));
  const before = clean.filter((y) => y.year <= baseTo);
  const base = pooledCost(before.slice(-n));
  const latest = [...years].sort((a, b) => a.year - b.year).at(-1);
  if (!recent || !latest) return null;
  return {
    recent, base: base && base.to < recent.from ? base : null,
    latest: { year: latest.year, cost: costPerHome(latest), units: latest.units_total, imputed: !!latest.imputed },
    change: base && base.to < recent.from ? Math.round(((recent.cost - base.cost) / base.cost) * 100) : null,
  };
}

/** A span of years as text: "2023–2025", or "2015–2018 except 2017" when a year inside it was skipped. */
export function yearSpan(p: { from: number; to: number; years: number[] }): string {
  if (p.from === p.to) return String(p.from);
  const skipped = [];
  for (let y = p.from; y <= p.to; y++) if (!p.years.includes(y)) skipped.push(y);
  return `${p.from}–${p.to}${skipped.length ? ` except ${skipped.join(' and ')}` : ''}`;
}

interface IndexYear { year: number; fisher: number }

/**
 * Restates dollars from one year in the dollars of `to` with the Census construction price index (Fisher, yearly
 * average). Null when either year has no index.
 */
export function deflator(index: IndexYear[], to?: number) {
  const by = new Map(index.map((i) => [i.year, i.fisher]));
  const target = to ?? Math.max(...index.map((i) => i.year));
  const base = by.get(target);
  return {
    year: target,
    adjust: (v: number, year: number) => {
      const f = by.get(year);
      return base && f ? (v * base) / f : null;
    },
  };
}

/** Cost per home pooled over some years, in today's (the deflator's) dollars: each year's value restated first. */
export function realPooledCost(ys: PermitYear[], d: ReturnType<typeof deflator>) {
  const units = ys.reduce((s, y) => s + y.units_total, 0);
  let value = 0;
  for (const y of ys) {
    const v = d.adjust(y.value_total ?? 0, y.year);
    if (v === null) return null;
    value += v;
  }
  return units ? value / units : null;
}

/** Virginia's key in permits.json `compare`: its state FIPS. Every other key is a 5-digit county FIPS. */
export const STATE = '51';

type CompareYear = HouseYear & { value_1: number };

/**
 * Cost per new single-family house for each place over the latest `n` years: a county's years that the Census
 * imputed are skipped (Virginia always mixes both, so it keeps every year and says how much was reported).
 */
export function compareCost(places: Record<string, { name: string; years: CompareYear[] }>, n = 3) {
  const all = Object.values(places).flatMap((p) => p.years.map((y) => y.year));
  if (!all.length) return null;
  const last = Math.max(...all), from = last - n + 1;
  const rows = Object.entries(places).map(([k, p]) => {
    const ys = p.years.filter((y) => y.year >= from && (k === STATE || !housesImputed(y)) && y.units_1 > 0);
    const units = ys.reduce((s, y) => s + y.units_1, 0);
    const value = ys.reduce((s, y) => s + y.value_1, 0);
    const reported = ys.reduce((s, y) => s + Math.min(y.reported_1, y.units_1), 0);
    return { k, name: p.name, units, years: ys.length, cost: units ? value / units : null, reportedPct: units ? Math.round((reported / units) * 100) : null };
  });
  return { from, to: last, rows: rows.sort((a, b) => (b.cost ?? -1) - (a.cost ?? -1)) };
}
