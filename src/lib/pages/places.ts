// Pages built from place records: the map, the historic places list, the growth list and each growth case page.
// Places come in as an argument (pages read them with getPlaces()), so these stay testable without Astro.
import { load } from '../data';
import { growthNearby } from './region';
import { mapFocus, parkKey, tagPoints } from './maps';
import { communityRows } from '../figures/communities';
import { fmtDay } from '../figures/format';
import { daysSince, sortCases, STALE_DAYS, STATUS_LABEL } from '../figures/growth';
import { REGISTRY } from '../site/sections';
import { layerOf, LAYERS, officialLabel, officialUrl, placeHref, placePath, placeSchema, placesGeo, slugOf, TYPE_LABEL, type Place } from '../site/places';

/** Places grouped by map layer, A to Z within each layer; empty layers left out. */
const byLayer = (places: Place[], layers = LAYERS) =>
  layers.map((l) => ({ ...l, items: places.filter((p) => layerOf(p) === l.id).sort((a, b) => a.name.localeCompare(b.name)) })).filter((g) => g.items.length);

const mapped = (p: Place) => typeof p.location.lat === 'number';

export function mapData(places: Place[], base: string, origin: string) {
  const comm = load('communities')?.communities;
  const communities = communityRows(comm ?? [], places);
  const focus = mapFocus();
  return {
    geo: { type: 'FeatureCollection' as const, features: tagPoints(focus, placesGeo(places, base).features) }, layers: LAYERS, park: parkKey(),
    focus: focus ? { bounds: focus.bounds.join(','), west: focus.west, legend: `${focus.legend} ${REGISTRY.maps.faded}` } : null,
    communityCount: comm?.length ?? 'the',
    groups: byLayer(places).map((g) => ({
      ...g, mapped: g.items.filter(mapped).length,
      items: g.items.map((p) => ({
        name: p.name, href: placeHref(p, base),
        note: `${TYPE_LABEL[p.type]}${p.location.community ? ` · ${p.location.community}` : ''}${p.location.precision === 'withheld' ? ' · not mapped' : ''}`,
      })),
    })),
    communities: communities.map((c) => ({
      name: c.name.replace(' (historical)', ''), fullName: c.name, slug: c.slug, at: `${c.lon},${c.lat}`, former: c.former,
      nearby: c.nearby.length ? `${c.nearby.length} ${c.nearby.length === 1 ? 'place' : 'places'}` : null,
    })),
    schema: {
      '@type': 'ItemList', '@id': `${origin}map/#communities-h`, name: 'Named communities in Madison County, Virginia',
      itemListElement: communities.map((c, i) => ({ '@type': 'ListItem', position: i + 1,
        item: { '@type': 'Place', name: `${c.name.replace(' (historical)', '')}, Madison County, Virginia`, url: `${origin}map/?community=${c.slug}`,
          geo: { '@type': 'GeoCoordinates', latitude: c.lat, longitude: c.lon } } })),
    },
  };
}

export function placesPageData(all: Place[], base: string, site: URL | undefined) {
  const places = all.filter((p) => p.type !== 'development');
  return {
    listed: places.filter((p) => p.register?.dhr_id).length,
    groups: byLayer(places, LAYERS.filter((l) => l.id !== 'development')).map((g) => ({
      ...g,
      items: g.items.map((p) => ({
        id: p.id, slug: slugOf(p), name: p.name, url: officialUrl(p), source: officialLabel(p), summary: p.summary,
        type: TYPE_LABEL[p.type], era: p.era, community: p.location.community, mapped: p.location.precision !== 'withheld',
      })),
    })),
    schema: {
      '@type': 'ItemList', name: 'Historic places in Madison County, Virginia',
      itemListElement: places.map((p, i) => ({ '@type': 'ListItem', position: i + 1, name: p.name, url: officialUrl(p), item: placeSchema(p, new URL(`${base}${placePath(p)}`, site).toString()) })),
    },
  };
}

export function growthData(places: Place[], base: string, site: URL | undefined) {
  const cases = sortCases(places.filter((p) => p.type === 'development'));
  const row = (p: Place) => {
    const d = p.development!, last = d.timeline?.at(-1);
    return { name: p.name, href: `${base}${placePath(p)}`, kind: d.kind, status: d.status, statusLabel: STATUS_LABEL[d.status], case: d.case, summary: p.summary,
      latest: last ? `${fmtDay(last.date)}: ${last.event}` : null };
  };
  const site_ = cases.filter((p) => p.development?.scope !== 'countywide');
  return {
    nearby: growthNearby(),
    site: site_.map(row),
    rules: cases.filter((p) => p.development?.scope === 'countywide').map(row),
    homes: site_.filter((p) => p.development?.status === 'proposed').reduce((s, p) => s + (p.development?.units ?? 0), 0),
    checked: fmtDay(cases.map((p) => p.development!.last_checked).sort().at(-1)),
    schema: {
      '@type': 'ItemList', name: 'Growth and land-use cases in Madison County, Virginia',
      itemListElement: cases.map((p, i) => ({ '@type': 'ListItem', position: i + 1, name: p.name, url: new URL(`${base}${placePath(p)}`, site).toString() })),
    },
  };
}

export const growthPaths = (places: Place[]) =>
  places.filter((p) => p.type === 'development').map((p) => ({ params: { slug: slugOf(p) }, props: { p } }));

/** One growth case page. The description is cut at a word near 155 characters for search results. */
export function growthCaseData(p: Place, base: string, site: URL | undefined, today: string) {
  const d = p.development!;
  const desc = `${p.name}: ${STATUS_LABEL[d.status]?.toLowerCase()} ${d.kind} in Madison County, Virginia. ${p.summary}`.replace(/\s+/g, ' ');
  return {
    d, url: new URL(`${base}${placePath(p)}`, site).toString(),
    statusLabel: STATUS_LABEL[d.status],
    stale: daysSince(d.last_checked, today) > STALE_DAYS, staleDays: STALE_DAYS,
    description: desc.length > 158 ? desc.slice(0, desc.lastIndexOf(' ', 154)) + '…' : desc,
  };
}
