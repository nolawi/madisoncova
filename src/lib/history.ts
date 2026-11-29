// Helpers for the local history pages: decennial shares and permit summaries.
export type Counts = Record<string, number>;

export interface DecRow { year: string; total: number; black: number; blackNH: number; pct: number; pctNH: number }

const pct1 = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);

/** Rows of Black population counts and shares by census year (sorted). */
export function decennialRows(counts: Record<string, Counts>): DecRow[] {
  return Object.keys(counts).sort().map((year) => {
    const c = counts[year]!;
    const total = c.P1_001 ?? 0;
    return { year, total, black: c.P1_004 ?? 0, blackNH: c.P2_006 ?? 0, pct: pct1(c.P1_004 ?? 0, total), pctNH: pct1(c.P2_006 ?? 0, total) };
  });
}

/** Change between first and last row: absolute and percent. */
export function change(rows: DecRow[], key: 'black' | 'total' | 'blackNH') {
  if (rows.length < 2) return null;
  const a = rows[0]![key], b = rows.at(-1)![key];
  return { diff: b - a, pct: a ? Math.round(((b - a) / a) * 1000) / 10 : null };
}

export interface PermitYear { year: number; units_total: number; units_1: number; imputed: boolean; value_total?: number }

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
