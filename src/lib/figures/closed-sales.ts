// Homes sold and median sale price by month (data/published/closed_sales.json, Redfin), laid out one row per month
// with a column pair per year.
import type { Dataset } from '../data';

/** Fewest sales a median needs before the market page shows it. */
export const MIN_FOR_MEDIAN = 10;

export interface MonthCell { sold: number; median: number | null }

/** The latest `span` years, newest first: a total for each (`through` is set while a year is unfinished) and Jan to Dec rows. */
export function soldByMonth(d: Dataset<'closed_sales'> | null, span = 3) {
  if (!d) return null;
  const cells = new Map(d.months.map((m) => [m.month, { sold: m.sold, median: m.sold >= MIN_FOR_MEDIAN ? m.median : null }]));
  const names = [...new Set(d.months.map((m) => m.month.slice(0, 4)))].slice(-span).reverse();
  const years = names.map((year) => {
    const months = d.months.filter((m) => m.month.startsWith(year));
    return { year, sold: months.reduce((n, m) => n + m.sold, 0), through: months.length < 12 ? months.at(-1)!.month : null };
  });
  const rows = Array.from({ length: 12 }, (_, i) => ({
    month: i + 1,
    cells: names.map((y): MonthCell | null => cells.get(`${y}-${String(i + 1).padStart(2, '0')}`) ?? null),
  }));
  return { years, rows };
}
