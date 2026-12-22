// New homes authorized by building permits: counts, averages and pace. From the Census Building Permits Survey
// (data/published/permits.json). What they cost is in build-cost.ts. Pure functions.

/** Site path of the page on building permits, for every link to it. */
export const PERMITS_PAGE = 'history/construction/';

/** One year in the home county: all housing units, with their declared value. */
export interface PermitYear { year: number; units_total: number; value_total?: number; imputed?: boolean }

/** One year in any county: single-family houses only. `reported_1` is what the county itself reported. */
export interface HouseYear { year: number; units_1: number; reported_1: number }

/** True when the Census Bureau filled in some or all of a county's houses that year. */
export const housesImputed = (y: HouseYear) => y.reported_1 < y.units_1;

/**
 * New homes permitted from `from` to the latest year: total, yearly average, lowest and highest year. Null when no
 * year is in range.
 */
export function permitSummary(years: PermitYear[], from: number) {
  const ys = years.filter((y) => y.year >= from).sort((a, b) => a.year - b.year);
  if (!ys.length) return null;
  const units = ys.reduce((s, y) => s + y.units_total, 0);
  const byUnits = [...ys].sort((a, b) => a.units_total - b.units_total || a.year - b.year);
  const first = ys[0], last = ys.at(-1)!;
  return {
    first: first.year, last: last.year, units, avg: units / ys.length,
    low: { year: byUnits[0].year, units: byUnits[0].units_total },
    high: { year: byUnits.at(-1)!.year, units: byUnits.at(-1)!.units_total },
  };
}

/**
 * Recent pace of new homes against the slowest stretch before it: the average per year over the latest `n` years,
 * and the lowest `n`-year average among the earlier runs. Null without two full runs.
 */
export function recentPace(years: PermitYear[], n = 5) {
  const ys = [...years].sort((a, b) => a.year - b.year);
  if (ys.length < 2 * n) return null;
  const run = (i: number) => {
    const r = ys.slice(i, i + n);
    return { from: r[0].year, to: r.at(-1)!.year, avg: r.reduce((s, y) => s + y.units_total, 0) / n };
  };
  const recent = run(ys.length - n);
  let low = run(0);
  for (let i = 1; i + n <= ys.length - n; i++) if (run(i).avg < low.avg) low = run(i);
  return { recent, low, ratio: low.avg ? recent.avg / low.avg : null };
}

/** "about double", "about triple" or "52% above" for a ratio of two paces. */
export function paceWords(ratio: number): string {
  const near = Math.round(ratio);
  if (near >= 2 && near <= 3 && Math.abs(ratio - near) <= 0.15) return `about ${near === 2 ? 'double' : 'triple'}`;
  const pct = Math.round((ratio - 1) * 100);
  return pct >= 0 ? `${pct}% above` : `${-pct}% below`;
}

/** Average new housing units per year by decade (only full or partial decades present in the data). */
export function byDecade(years: PermitYear[]): { decade: string; years: number; units: number; avg: number; imputed: number }[] {
  const g = new Map<number, PermitYear[]>();
  for (const y of years) {
    const d = Math.floor(y.year / 10) * 10;
    g.set(d, [...(g.get(d) ?? []), y]);
  }
  return [...g.entries()].sort((a, b) => a[0] - b[0]).map(([d, ys]) => {
    const units = ys.reduce((s, y) => s + y.units_total, 0);
    return { decade: `${d}s`, years: ys.length, units, avg: Math.round(units / ys.length), imputed: ys.filter((y) => y.imputed).length };
  });
}

/** New single-family houses a year over the `n` years ending `to` (default: the latest), and how many of those years were imputed. */
export function housePace(years: HouseYear[], n = 5, to = Math.max(...years.map((y) => y.year))) {
  const ys = years.filter((y) => y.year > to - n && y.year <= to);
  if (ys.length < n) return null;
  return {
    from: to - n + 1, to, avg: ys.reduce((s, y) => s + y.units_1, 0) / n,
    imputed: ys.filter(housesImputed).length,
  };
}
