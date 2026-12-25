// Picks what the homepage hub shows from the published data. Pure functions so they can be tested.
import type { Place } from '../site/places';

/** Places featured on the homepage, in display order. Public or well-known records with their own pages. */
export const FEATURED_PLACES = [
  'mcva-hebron-lutheran-church', 'mcva-madison-county-courthouse', 'mcva-camp-hoover',
  'mcva-corbin-cabin', 'mcva-hoffman-round-barn', 'mcva-criglersville-school',
];

export function featuredPlaces(places: Place[], ids = FEATURED_PLACES): Place[] {
  const byId = new Map(places.map((p) => [p.id, p]));
  return ids.map((id) => byId.get(id)).filter((p): p is Place => !!p);
}

interface Tracked { place: Place; date: string; event: string; upcoming: boolean }

/**
 * Site-level land-use cases for the growth tracker: cases with a step on or after `today` first (soonest first),
 * then the most recently recorded steps. Countywide rule changes and decided cases (denied, withdrawn) are left out.
 */
export function growthTracker(places: Place[], today: string, n = 3): Tracked[] {
  const rows: Tracked[] = [];
  for (const p of places) {
    const d = p.development;
    if (p.type !== 'development' || !d || d.scope === 'countywide' || ['denied', 'withdrawn'].includes(d.status)) continue;
    const steps = [...(d.timeline ?? [])].sort((a, b) => a.date.localeCompare(b.date));
    if (!steps.length) continue;
    const next = steps.find((s) => s.date >= today);
    const s = next ?? steps.at(-1)!;
    rows.push({ place: p, date: s.date, event: s.event, upcoming: !!next });
  }
  rows.sort((a, b) => Number(b.upcoming) - Number(a.upcoming)
    || (a.upcoming ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date))
    || a.place.id.localeCompare(b.place.id));
  return rows.slice(0, n);
}

/** True when an ISO date is more than `months` calendar months before `today` (both YYYY-MM-DD). */
export function olderThanMonths(date: string, today: string, months = 6): boolean {
  const [y, m, d] = today.split('-').map(Number);
  const cutoff = new Date(Date.UTC(y, m - 1 - months, d)).toISOString().slice(0, 10);
  return date < cutoff;
}

/** The latest recorded sale (by date, then instrument id), or null. */
export function latestSale<T extends { date: string | null; id: string }>(txs: T[]): T | null {
  let best: T | null = null;
  for (const t of txs) {
    if (!t.date) continue;
    if (!best || t.date > best.date! || (t.date === best.date && t.id > best.id)) best = t;
  }
  return best;
}

/** Latest agenda date the weekly watcher has read, from data/published/agenda_watch.json. */
export function lastAgenda(watch: { seen?: Record<string, { date: string }> } | null): string | null {
  const dates = Object.values(watch?.seen ?? {}).map((a) => a.date).sort();
  return dates.at(-1) ?? null;
}
