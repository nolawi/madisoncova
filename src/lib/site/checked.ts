// Checked dates on hand-entered facts (issue #113). Facts typed in by hand from a listing, an ordinance or a
// county page carry the day someone last compared them with the source: `checked` (a file or block), or
// `last_checked` (a development case). tests/checked.test.ts runs these rules over src/content/ and data/manual/;
// scripts/checked_dates.py lists the stale ones in the weekly refresh PR with the same limits.

/** Keys that hold a checked date. */
const KEYS = new Set(['checked', 'last_checked']);

/** Days before a checked date is stale: listing facts (prices, status) change fastest. */
export const STALE_AFTER = { listing: 45, other: 180 } as const;

/** Files whose facts are listings (kept in step with scripts/checked_dates.py). */
const LISTING_FILES = ['src/content/build.yaml', 'src/content/land-for-sale.yaml'];

interface CheckedDate { file: string; path: string; value: unknown }

/** Every checked date in a parsed YAML file, with its key path (e.g. `places.3.development.last_checked`). */
export function findChecked(file: string, doc: unknown, at = ''): CheckedDate[] {
  if (Array.isArray(doc)) return doc.flatMap((v, i) => findChecked(file, v, at ? `${at}.${i}` : String(i)));
  if (!doc || typeof doc !== 'object') return [];
  return Object.entries(doc).flatMap(([k, v]) => {
    const p = at ? `${at}.${k}` : k;
    return KEYS.has(k) ? [{ file, path: p, value: v }] : findChecked(file, v, p);
  });
}

/** A real calendar day as YYYY-MM-DD, or null. */
export function parseDay(value: unknown): string | null {
  const s = value instanceof Date ? value.toISOString().slice(0, 10) : typeof value === 'string' ? value : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s ? s : null;
}

interface DateReport { errors: string[]; stale: string[] }

/** Errors (unparseable or future dates) and stale warnings for the dates found, relative to `today` (YYYY-MM-DD). */
export function checkDates(dates: CheckedDate[], today: string): DateReport {
  const errors: string[] = [], stale: string[] = [];
  for (const d of dates) {
    const day = parseDay(d.value);
    if (!day) { errors.push(`${d.file}: ${d.path} is not a YYYY-MM-DD date (${JSON.stringify(d.value)})`); continue; }
    if (day > today) { errors.push(`${d.file}: ${d.path} ${day} is in the future`); continue; }
    const limit = LISTING_FILES.includes(d.file) ? STALE_AFTER.listing : STALE_AFTER.other;
    const age = Math.round((Date.parse(today) - Date.parse(day)) / 86400000);
    if (age > limit) stale.push(`${d.file}: ${d.path} is ${day}, ${age} days old (re-check every ${limit} days)`);
  }
  return { errors, stale };
}
