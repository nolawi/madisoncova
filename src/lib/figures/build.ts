// "What gets built here": new homes permitted per year and their declared construction cost, from the Census
// Building Permits Survey (data/published/permits.json). Pure functions.
import type { Point } from './charts';

interface PermitYear { year: number; units_total: number; value_total?: number; imputed?: boolean }

/** One year's declared construction cost per new home, or null without a value. */
export const costPerHome = (y: PermitYear) => (y.value_total && y.units_total ? y.value_total / y.units_total : null);

/**
 * New homes permitted from `from` to the latest year: total, yearly average, lowest and highest year, and the
 * declared construction cost per home in the first and last year. Null when no year is in range.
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
    costFirst: costPerHome(first), costLast: costPerHome(last),
  };
}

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

interface DecadeYear extends PermitYear { year: number }

/** New homes by decade from `from` on (the last decade may be partial), with the label "2020–2025" when it is. */
export function homesByDecade(years: DecadeYear[], from = 2000) {
  const g = new Map<number, DecadeYear[]>();
  for (const y of years.filter((x) => x.year >= from)) {
    const d = Math.floor(y.year / 10) * 10;
    g.set(d, [...(g.get(d) ?? []), y]);
  }
  return [...g.entries()].sort((a, b) => a[0] - b[0]).map(([d, ys]) => {
    const last = Math.max(...ys.map((y) => y.year));
    return { label: last < d + 9 ? `${d}–${last}` : `${d}s`, units: ys.reduce((s, y) => s + y.units_total, 0), years: ys.length };
  });
}

interface Est { e: number | null; m?: number | null }

/**
 * Share of homes built in 2000 or later, from ACS B25034 (year structure built, 2020 vintage tables: _002 2020 or
 * later, _003 2010–2019, _004 2000–2009). Returns the estimate, its parts and the margin of the newer count.
 */
export function newerShare(b: Record<string, Est | undefined>) {
  const total = b.B25034_001?.e, parts = ['B25034_004', 'B25034_003', 'B25034_002'].map((k) => b[k]?.e ?? null);
  if (!total || parts.some((p) => p === null)) return null;
  const [d2000, d2010, d2020] = parts as number[];
  const newer = d2000 + d2010 + d2020;
  const moes = ['B25034_002', 'B25034_003', 'B25034_004'].map((k) => b[k]?.m ?? 0);
  return {
    total, newer, d2000, d2010, d2020, pct: Math.round((newer / total) * 100),
    moe: Math.round(Math.sqrt(moes.reduce((s, m) => s + m * m, 0))),
  };
}
