// Census helpers: labels, estimate/MOE formatting and derived shares (with propagated MOE).
export interface Cell { e: number | null; m?: number | null; m_note?: string }
export type Geo = Record<string, Cell>;

export const fmtN = (v: number | null | undefined) => (v === null || v === undefined ? '—' : Math.round(v).toLocaleString('en-US'));
export const fmtUSD = (v: number | null | undefined) =>
  v === null || v === undefined ? '—' : v.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

export function moe(c: Cell | undefined, usd = false): string {
  if (!c) return '';
  if (c.m === null || c.m === undefined) return c.m_note === 'controlled' ? 'controlled total (no sampling error)' : 'MOE unavailable';
  return `± ${usd ? fmtUSD(c.m) : fmtN(c.m)}`;
}

/** Share of a part in a total with the Census Bureau's approximate MOE for proportions. */
export function share(part: Cell | undefined, total: Cell | undefined): { pct: number | null; moe: number | null } {
  if (!part || part.e === null || !total?.e) return { pct: null, moe: null };
  const p = part.e / total.e;
  const mp = part.m ?? 0, mt = total.m ?? 0;
  const inner = mp ** 2 - p ** 2 * mt ** 2;
  const m = (Math.sqrt(inner > 0 ? inner : mp ** 2 + p ** 2 * mt ** 2) / total.e) * 100;
  return { pct: Math.round(p * 1000) / 10, moe: Math.round(m * 10) / 10 };
}

/** Coefficient of variation: flag estimates too noisy to rely on. */
export function reliability(c: Cell | undefined): 'ok' | 'use caution' | 'unreliable' | '' {
  if (!c || !c.e || c.m === null || c.m === undefined) return '';
  const cv = c.m / 1.645 / c.e;
  return cv > 0.4 ? 'unreliable' : cv > 0.15 ? 'use caution' : 'ok';
}

export const ROWS: [string, string, boolean?][] = [
  ['B01003_001', 'Total population'],
  ['B25001_001', 'Housing units'],
  ['B25002_002', 'Occupied housing units'],
  ['B25002_003', 'Vacant housing units (includes seasonal homes)'],
  ['B25003_002', 'Owner-occupied homes'],
  ['B25003_003', 'Renter-occupied homes'],
  ['B25077_001', 'Median value, owner-occupied homes (owner estimate)', true],
  ['B19013_001', 'Median household income', true],
  ['B25035_001', 'Median year structure built'],
];
