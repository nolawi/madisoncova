// Broadband subscriptions (ACS B28002) by county: the earliest and latest 5-year periods side by side.
import type { Dataset } from '../data/schemas';

interface BroadbandRow { fips: string; name: string; first: number | null; last: number | null; change: number | null; focus: boolean; state: boolean }

const pts = (v: number | null) => (v === null ? null : Math.round(v * 1000) / 10);

/** One row per county (and the state), sorted by latest share, highest first. Shares are percentages to one decimal. */
export function broadbandRows(d: Dataset<'broadband'> | null) {
  if (!d) return null;
  const first = d.periods[0], last = d.periods[d.periods.length - 1];
  const rows: BroadbandRow[] = Object.keys(last.geos).map((fips) => {
    const a = pts(first.geos[fips]?.share ?? null), b = pts(last.geos[fips].share);
    return { fips, name: d.meta.names[fips] ?? fips, first: a, last: b, change: a !== null && b !== null ? Math.round((b - a) * 10) / 10 : null,
      focus: fips === d.meta.focus, state: fips === d.meta.state };
  }).sort((x, y) => (y.last ?? -1) - (x.last ?? -1));
  const focus = rows.find((r) => r.focus) ?? null;
  return { rows, focus, firstPeriod: first.period, lastPeriod: last.period, stateRow: rows.find((r) => r.state) ?? null };
}
