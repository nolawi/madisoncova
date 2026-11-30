// "What gets built here": new homes permitted per year and their declared construction cost, from the Census
// Building Permits Survey (data/published/permits.json). Pure functions.

interface PermitYear { year: number; units_total: number; value_total?: number }

/** One year's declared construction cost per new home, or null without a value. */
const costPerHome = (y: PermitYear) => (y.value_total && y.units_total ? y.value_total / y.units_total : null);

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
