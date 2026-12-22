// Helpers for the local history pages: decennial counts and shares.
type Counts = Record<string, number>;

interface DecRow { year: string; total: number; black: number; blackNH: number; pct: number; pctNH: number }

const pct1 = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);

/** Rows of Black population counts and shares by census year (sorted). */
export function decennialRows(counts: Record<string, Counts>): DecRow[] {
  return Object.keys(counts).sort().map((year) => {
    const c = counts[year];
    const total = c.P1_001 ?? 0;
    return { year, total, black: c.P1_004 ?? 0, blackNH: c.P2_006 ?? 0, pct: pct1(c.P1_004 ?? 0, total), pctNH: pct1(c.P2_006 ?? 0, total) };
  });
}

/** Change between first and last row: absolute and percent. */
export function change(rows: DecRow[], key: 'black' | 'total' | 'blackNH') {
  if (rows.length < 2) return null;
  const a = rows[0][key], b = rows.at(-1)![key];
  return { diff: b - a, pct: a ? Math.round(((b - a) / a) * 1000) / 10 : null };
}
