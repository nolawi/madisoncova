// Figures that compare the home county with the counties next door: homes sold, population and new houses. Pure functions.
import { MIN_FOR_MEDIAN } from './closed-sales';

interface SoldMonth { month: string; sold: number; median: number | null }

/** Homes sold per year over the latest `span` years, newest first, and the latest month with enough sales for a median. */
export function soldByYear(months: SoldMonth[], span = 4) {
  const totals = new Map<string, number>();
  for (const m of months) totals.set(m.month.slice(0, 4), (totals.get(m.month.slice(0, 4)) ?? 0) + m.sold);
  const latest = months.filter((m) => m.sold >= MIN_FOR_MEDIAN && m.median !== null).at(-1);
  return {
    years: [...totals].slice(-span).reverse().map(([year, sold]) => ({ year, sold })),
    median: latest ? { month: latest.month, sold: latest.sold, value: latest.median! } : null,
  };
}

/** Change from the April 2020 base to the latest estimate. */
export function populationGrowth(c: { base: number; points: { year: number; population: number }[] }) {
  const last = c.points.at(-1)!;
  const diff = last.population - c.base;
  return { from: c.base, to: last.population, year: last.year, diff, pct: Math.round((diff / c.base) * 1000) / 10 };
}

interface HouseYear { year: number; units_1: number; reported_1: number }

/** New single-family houses a year over the `n` years ending `to` (default: the latest), and how many of those years were imputed. */
export function housePace(years: HouseYear[], n = 5, to = Math.max(...years.map((y) => y.year))) {
  const ys = years.filter((y) => y.year > to - n && y.year <= to);
  if (ys.length < n) return null;
  return {
    from: to - n + 1, to, avg: ys.reduce((s, y) => s + y.units_1, 0) / n,
    imputed: ys.filter((y) => y.reported_1 < y.units_1).length,
  };
}
