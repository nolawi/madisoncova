// Shared place records (data/published/places.json, built by `python3 -m pipeline.places`).
import { readPublished } from './data';

export interface Source { title: string; url: string; accessed: string; reuse: string }
export interface Location { precision: 'exact' | 'approximate' | 'community' | 'withheld'; lat?: number; lon?: number; community?: string; note?: string; source?: string }
export interface Step { date: string; event: string; body?: string; url?: string }
export interface Development {
  status: string; kind: string; case?: string; acres?: number; units?: number; megawatts?: number; applicant?: string;
  tax_map?: string[]; last_checked: string; timeline?: Step[]; scope?: 'site' | 'countywide';
}
export interface Place {
  id: string; name: string; type: string; era?: string; access: string; location: Location; summary: string;
  register?: { dhr_id?: string; vlr?: string; nrhp?: string; nrhp_ref?: string; nhl?: boolean };
  tags?: string[]; collections: string[]; sources: Source[]; status: string; links?: { label: string; href: string }[];
  website?: string; development?: Development; history?: string[];
}

export function allPlaces(): Place[] {
  return readPublished<{ places: Place[] }>('places')?.places ?? [];
}

export function placesMeta(): Record<string, any> {
  return readPublished<any>('places')?.meta?.collections ?? {};
}

export const slugOf = (p: Place) => p.id.replace(/^mcva-/, '');

/**
 * Path (relative to base) for a record on this site. Land-use cases have their own page; historic places do not
 * (#40): they are entries on /places/ and link out to their official record (see officialUrl).
 */
export function placePath(p: Place): string {
  return p.type === 'development' ? `growth/${slugOf(p)}/` : `places/#${slugOf(p)}`;
}

/** The official record for a place: its own website (e.g. NPS), its Virginia DHR register page, or its first source. */
export function officialUrl(p: Place): string {
  if (p.website) return p.website;
  if (p.register?.dhr_id) return `https://www.dhr.virginia.gov/historic-registers/${p.register.dhr_id}/`;
  return p.sources[0].url;
}

/** Short name of the body that keeps a place's official record. */
export function officialLabel(p: Place): string {
  const u = officialUrl(p);
  if (['winery', 'vineyard', 'brewery'].includes(p.type) && p.website) return 'Official website';
  if (u.includes('dhr.virginia.gov')) return 'Virginia DHR register entry';
  if (u.includes('nps.gov')) return 'National Park Service';
  if (u.includes('madisonco.virginia.gov')) return 'Madison County historic sites';
  return 'Official record';
}

/** Where a place's name links: the official record for places, the case page for land-use cases. */
export function placeHref(p: Place, base: string): string {
  return p.type === 'development' ? `${base}${placePath(p)}` : officialUrl(p);
}

export const inCollection = (c: string) => allPlaces().filter((p) => p.collections.includes(c));

export const TYPE_LABEL: Record<string, string> = {
  'historic-home': 'Historic home', farm: 'Historic farm', barn: 'Barn', mill: 'Mill', church: 'Church', school: 'School',
  civic: 'Civic building', district: 'Historic district', archaeological: 'Archaeological site', landmark: 'Landmark',
  'log-structure': 'Log building', community: 'Community', park: 'Park', winery: 'Winery', vineyard: 'Vineyard',
  brewery: 'Brewery', development: 'Development',
};

export const PRECISION_TEXT: Record<string, string> = {
  exact: 'Shown at its location.',
  approximate: 'Shown at an approximate location.',
  community: 'Private property: shown only at its community, not at the building.',
  withheld: 'Not shown on the map.',
};

/** Map layer a place belongs to. */
export function layerOf(p: Place): string {
  if (p.type === 'development') return 'development';
  if (['winery', 'vineyard', 'brewery'].includes(p.type)) return 'wine';
  if (p.collections.includes('log-structures') || p.type === 'log-structure') return 'log';
  if (p.register?.dhr_id) return 'register';
  return 'landmark';
}

export const LAYERS: { id: string; label: string; color: string; darkColor: string }[] = [
  { id: 'register', label: 'Historic register', color: '#7c2d12', darkColor: '#f0a35e' },
  { id: 'log', label: 'Log buildings', color: '#6b4f1d', darkColor: '#e3c27a' },
  { id: 'landmark', label: 'Landmarks', color: '#5b3f8c', darkColor: '#c9b3f0' },
  { id: 'wine', label: 'Wineries and breweries', color: '#8c1d4a', darkColor: '#f2a6c4' },
  { id: 'development', label: 'Developments', color: '#1d4f8c', darkColor: '#9cc3f0' },
];

/** GeoJSON for the map: only places with a point. */
export function placesGeo(places: Place[], base: string) {
  return {
    type: 'FeatureCollection',
    features: places.filter((p) => typeof p.location.lat === 'number').map((p) => ({
      type: 'Feature',
      properties: { id: p.id, name: p.name, layer: layerOf(p), kind: TYPE_LABEL[p.type] ?? p.type, precision: p.location.precision, href: placeHref(p, base), external: p.type !== 'development', linkText: p.type === 'development' ? 'Read more' : officialLabel(p) },
      geometry: { type: 'Point', coordinates: [p.location.lon, p.location.lat] },
    })),
  };
}

export const fmtDay = (d?: string) => {
  if (!d) return '';
  const [y, m, day] = d.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, day)).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
};

/** schema.org node for a place page. Private places carry no coordinates. */
/** JSON-LD for a record. `url` is its URL on this site (a case page, or the /places/ entry). */
export function placeSchema(p: Place, url: string): object {
  const type = p.type === 'church' ? 'Church' : p.type === 'winery' ? 'Winery' : p.type === 'brewery' ? 'Brewery'
    : p.type === 'park' ? 'Park' : p.type === 'school' ? 'School' : p.type === 'community' ? 'Place'
    : p.type === 'development' ? 'Place' : 'LandmarksOrHistoricalBuildings';
  const node: any = {
    '@type': type, '@id': url.includes('#') ? url : `${url}#place`, name: p.name, description: p.summary,
    url: p.type === 'development' ? url : officialUrl(p),
    containedInPlace: { '@type': 'AdministrativeArea', name: 'Madison County, Virginia' },
    subjectOf: p.sources.slice(0, 3).map((s) => ({ '@type': 'CreativeWork', name: s.title, url: s.url })),
  };
  if (p.location.precision === 'exact' && p.access === 'public') node.geo = { '@type': 'GeoCoordinates', latitude: p.location.lat, longitude: p.location.lon };
  if (p.website) node.sameAs = [p.website];
  return node;
}
