// Figures that compare the home county with the counties next door: homes sold and population. New houses are in permits.ts. Pure functions.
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
