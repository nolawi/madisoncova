// Named communities from data/published/communities.json (USGS GNIS populated places, refreshed by the pipeline).
// Shown on /map/ and the homepage; no community has its own page (docs/CONTENT.md).
import type { Place } from '../site/places';

interface Community { name: string; lat: number; lon: number; gnis_id?: number; quad?: string; class?: string }
interface CommunityRow extends Community { slug: string; former: boolean; nearby: Place[] }

/** Better-known communities, listed first on the homepage map block when they are in the data. */
const MAIN_COMMUNITIES = ['Madison', 'Wolftown', 'Etlan', 'Criglersville', 'Graves Mill', 'Syria', 'Leon', 'Rochelle', 'Brightwood', 'Banco', 'Locust Dale', 'Madison Mills'];

/** URL slug for a community (the map's ?community= value). */
export const communitySlug = (name: string) =>
  name.toLowerCase().replace(/\(historical\)/, 'former').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Great-circle distance in km. */
function km(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/**
 * Communities A to Z, each with the mapped places (not developments) within `radius` km or recorded at that community.
 * A place counts once, at its nearest community.
 */
export function communityRows(list: Community[], places: Place[], radius = 3): CommunityRow[] {
  const rows: CommunityRow[] = list.map((c) => ({ ...c, slug: communitySlug(c.name), former: /\(historical\)/.test(c.name), nearby: [] }));
  for (const p of places) {
    if (p.type === 'development') continue;
    const named = p.location.community && rows.find((r) => r.name === p.location.community);
    if (named) { named.nearby.push(p); continue; }
    const { lat, lon } = p.location;
    if (typeof lat !== 'number' || typeof lon !== 'number') continue;
    let best: CommunityRow | undefined, bestKm = radius;
    for (const r of rows) { const d = km(r, { lat, lon }); if (d <= bestKm) { best = r; bestKm = d; } }
    best?.nearby.push(p);
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name));
}

/** The better-known communities that are in the data, in MAIN_COMMUNITIES order. */
export function mainCommunities(rows: CommunityRow[]): CommunityRow[] {
  return MAIN_COMMUNITIES.map((n) => rows.find((r) => r.name === n)).filter((r): r is CommunityRow => !!r);
}
