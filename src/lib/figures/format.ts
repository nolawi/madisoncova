// Number and date formatting shared by pages, components, browser scripts and tests. Pure; no imports.

/** Whole dollars, e.g. $417,382; a dash when missing. */
export const usd = (n: number | null | undefined): string =>
  n === null || n === undefined ? '—' : n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

/** Dollars rounded to the nearest $100, e.g. $17,200. */
export const usdRound = (n: number) => `$${(Math.round(n / 100) * 100).toLocaleString('en-US')}`;

/**
 * A Zillow typical home value (or a difference between two), rounded to the nearest $100 everywhere it shows (#158),
 * e.g. $417,400; a dash when missing.
 */
export const homeValue = (n: number | null | undefined): string => (n === null || n === undefined ? '—' : usdRound(n));

/** Whole number with separators; a dash when missing. */
export const fmtN = (v: number | null | undefined) => (v === null || v === undefined ? '—' : Math.round(v).toLocaleString('en-US'));

/** Acreage to three decimals, marked when some parcels have no acreage. */
export const acres = (n: number | null, complete = true): string =>
  n === null ? 'Unknown' : `${n.toLocaleString('en-US', { maximumFractionDigits: 3 })}${complete ? '' : ' (partial)'}`;

/** Short date (Jan 18, 2022) from YYYY-MM-DD, month and year from YYYY-MM, or the year alone. */
export function fmtDate(iso: string | null): string {
  if (!iso) return 'Unknown';
  const [y, m, d] = iso.split('-').map(Number);
  if (!y) return 'Unknown';
  if (!m) return String(y);
  const opts: Intl.DateTimeFormatOptions = d
    ? { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' }
    : { year: 'numeric', month: 'long', timeZone: 'UTC' };
  return new Date(Date.UTC(y, m - 1, d || 1)).toLocaleDateString('en-US', opts);
}

/** Long date (January 18, 2022) from YYYY-MM-DD; empty when missing. */
export const fmtDay = (d?: string) => {
  if (!d) return '';
  const [y, m, day] = d.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, day)).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
};

/** Signed percent, e.g. +82.4%; empty when missing. */
export const pct = (v?: number | null) => (typeof v === 'number' ? `${v > 0 ? '+' : ''}${v}%` : '');

/** Month and year from YYYY-MM, e.g. October 2026; empty when missing. */
export const monthYear = (ym?: string) =>
  ym ? new Date(`${ym}-15T00:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }) : '';

/** Join names as prose: "a", "a and b", "a, b and c". */
export const listNames = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0] ?? '');
