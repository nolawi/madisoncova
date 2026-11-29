// Helpers for the growth and developments pages.
import type { Place } from '../site/places';

export const STATUS_LABEL: Record<string, string> = {
  proposed: 'Proposed', 'under-review': 'Under review', approved: 'Approved', denied: 'Denied', withdrawn: 'Withdrawn',
  'on-hold': 'On hold', 'under-construction': 'Under construction', built: 'Built', open: 'Open', adopted: 'Adopted',
  'in-progress': 'In progress', study: 'Being studied',
};

/** Order for listing: live proposals first, then work under way, then decided cases. */
const ORDER = ['proposed', 'under-review', 'on-hold', 'in-progress', 'under-construction', 'study', 'open', 'approved', 'adopted', 'built', 'denied', 'withdrawn'];

export function sortCases(cases: Place[]): Place[] {
  const last = (p: Place) => p.development?.timeline?.at(-1)?.date ?? '';
  return [...cases].sort((a, b) => ORDER.indexOf(a.development!.status) - ORDER.indexOf(b.development!.status) || last(b).localeCompare(last(a)));
}

/** Days since a YYYY-MM-DD date, relative to `today` (YYYY-MM-DD). */
export function daysSince(date: string, today: string): number {
  return Math.round((Date.parse(today) - Date.parse(date)) / 86400000);
}

export const STALE_DAYS = 60;
