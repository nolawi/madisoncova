// Picks what the homepage hub shows from the published data. Pure functions so they can be tested.
import type { Place } from '../site/places';
import { PERMITS_PAGE } from './permits';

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

interface Fact { text: string; href: string; link: string }

/**
 * Live facts for the homepage strip, computed from published data (Census, permits, place names), each linking to
 * the page that cites its source. The population count links to a general Census page (`census`, an outside https
 * URL from src/content/sources.yaml) when given, not the Black population history (#159). Facts whose data is missing
 * are left out. Written facts live in
 * src/content/facts.yaml (src/lib/facts.ts).
 */
export function hubFacts(d: {
  decennial?: any; permits?: any; places?: Place[]; communities?: number; census?: { url: string; label: string };
}): Fact[] {
  const out: Fact[] = [];
  const pop = (y: string) => d.decennial?.counts?.[y]?.P1_001 as number | undefined;
  const p20 = pop('2020'), p10 = pop('2010');
  if (p20 && p10) {
    const ch = Math.round(((p20 - p10) / p10) * 1000) / 10;
    out.push({ text: `${p20.toLocaleString('en-US')} people lived in the county at the 2020 Census, ${ch >= 0 ? 'up' : 'down'} ${Math.abs(ch)}% from 2010.`, href: d.census?.url ?? 'history/', link: d.census?.label ?? 'More facts' });
  }
  const years: any[] = d.permits?.years ?? [];
  if (years.length) {
    const units = years.reduce((s, y) => s + (y.units_total ?? 0), 0);
    out.push({ text: `${units.toLocaleString('en-US')} new homes were authorized by building permits from ${years[0].year} to ${years.at(-1).year}.`, href: PERMITS_PAGE, link: 'Construction since 2000' });
  }
  if (d.communities) out.push({ text: `The county has ${d.communities} named communities in the federal place-name register.`, href: 'map/#communities-h', link: 'See them on the map' });
  return out;
}
