// Helpers for the nearby-county comparison on the market page.

/** Counties left out of the comparison (FIPS keys). Page County is on the Shenandoah Valley side of the Blue Ridge. */
export const EXCLUDED_FROM_COMPARE = ['51-139'];

export interface CompareRow { k: string; name: string; t: any }

export function compareRows(market: any, exclude: string[] = []): CompareRow[] {
  return Object.entries(market?.series ?? {})
    .filter(([k]) => !exclude.includes(k))
    .map(([k, s]: [string, any]) => ({ k, name: s.region, t: s.trailing }))
    .filter((r) => r.t?.latest_value)
    .sort((a, b) => b.t.latest_value - a.t.latest_value);
}

const ORD = ['', 'the most', 'the second most', 'the third most'];
const LABEL: Record<string, string> = { change_10y: '10 years', change_5y: '5 years', change_1y: 'the past year' };

/**
 * One factual sentence on where the focus county ranks by percentage change.
 * Only rankings in the top three are mentioned; returns null when there is nothing notable.
 */
export function rankSummary(rows: CompareRow[], focus: string): string | null {
  const me = rows.find((r) => r.k === focus);
  if (!me) return null;
  const parts: string[] = [];
  const byRank = new Map<number, string[]>();
  for (const key of ['change_10y', 'change_5y', 'change_1y']) {
    const v = me.t[key]?.pct;
    if (typeof v !== 'number') continue;
    const rank = 1 + rows.filter((r) => typeof r.t[key]?.pct === 'number' && r.t[key].pct > v).length;
    const ties = rows.filter((r) => r.k !== focus && r.t[key]?.pct === v).map((r) => r.name.replace(' County', ''));
    const tie = ties.length ? `, tied with ${ties.join(' and ')}` : '';
    if (rank <= 3) byRank.set(rank, [...(byRank.get(rank) ?? []), `${LABEL[key]} (${v > 0 ? '+' : ''}${v}%${tie})`]);
  }
  for (const [rank, items] of [...byRank.entries()].sort((a, b) => a[0] - b[0])) {
    const list = items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}` : items[0];
    parts.push(`${ORD[rank]} over ${list}`);
  }
  if (!parts.length) return null;
  return `Of these ${rows.length} counties, ${me.name}'s typical home value rose ${parts.join(', and ')}.`;
}

type Period = 'change_10y' | 'change_5y' | 'change_1y';
const PERIOD_LABEL: Record<Period, string> = { change_10y: '10 years', change_5y: '5 years', change_1y: '1 year' };

/**
 * Rows for the comparison bar panels (components/CompareBars.astro): one panel per period, counties sorted by percent
 * change, highest first, the focus county highlighted and first among ties. Counties without a figure are left out.
 */
export function comparePanels(rows: CompareRow[], focus: string, periods: Period[]) {
  return periods.map((key) => ({
    key, label: PERIOD_LABEL[key],
    rows: rows
      .filter((r) => typeof r.t[key]?.pct === 'number')
      .sort((a, b) => b.t[key].pct - a.t[key].pct || (a.k === focus ? -1 : b.k === focus ? 1 : 0))
      .map((r) => ({ label: r.name.replace(' County', ''), v: r.t[key].pct as number, highlight: r.k === focus, note: `since ${r.t[key].from}` })),
  }));
}
