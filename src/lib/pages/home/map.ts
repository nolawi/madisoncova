// The homepage map: its points and layers, the legend, the opening view and the better-known communities.
import { load, type Dataset } from '../../data';
import { communityRows, mainCommunities } from '../../figures/communities';
import { LAYERS, placesGeo, type Place } from '../../site/places';
import type { landBlock } from '../land';
import { LAND_LAYER, landForSaleGeo } from '../land-for-sale';
import { mapFocus, parkKey, tagPoints } from '../maps';

export function mapBlock({ places, base, areas, land, comm }: {
  places: Place[]; base: string; areas: Dataset<'areas'> | null; land: ReturnType<typeof landBlock>;
  comm: Dataset<'communities'>['communities'];
}) {
  // The mini map shows ZIP 22727 only (#143): places inside it, west of town first and drawn larger by the script.
  const focus = mapFocus();
  const AREA_RANK: Record<string, number> = { west: 0, town: 1, east: 2, other: 3 };
  const tagged = tagPoints(focus, placesGeo(places, base).features)
    .filter((f) => !focus || f.properties.ar !== 'other')
    .sort((a, b) => AREA_RANK[a.properties.ar] - AREA_RANK[b.properties.ar]);
  // Land for sale (src/content/land-for-sale.yaml) on top: every lot is toward the Blue Ridge or just past the ZIP line.
  const lots = land && land.forSale.listings.length ? landForSaleGeo(land.forSale.listings, load('parcels')?.parcels ?? {}, land.forSale.mapHref) : [];
  const mapLayers = lots.length ? [LAND_LAYER, ...LAYERS] : LAYERS;
  const geo = { type: 'FeatureCollection' as const, features: [...tagged, ...lots] };
  const communities = communityRows(comm, places);
  const commArea = (name: string) => areas?.communities[name]?.ar ?? 'other';
  return {
    geo, layers: mapLayers, park: parkKey(),
    legend: mapLayers.map((l) => ({ ...l, n: geo.features.filter((f) => f.properties.layer === l.id).length })).filter((l) => l.n),
    communities: mainCommunities(communities).filter((c) => !focus || commArea(c.name) !== 'other')
      .sort((a, b) => AREA_RANK[commArea(a.name)] - AREA_RANK[commArea(b.name)])
      .map((c) => ({ name: c.name, href: `${base}map/?community=${c.slug}` })),
    communityCount: communities.length,
    focus: focus ? {
      // Lots over the county line (#235) widen the opening view, so visitors see them without panning.
      bounds: lotView(focus.bounds, lots).join(','), west: focus.west,
      legend: `The dashed outline is ZIP ${focus.zip} and the shaded area is the ${focus.names.town}. ${lots.length ? 'Outside the ZIP, only land for sale is shown. It has the largest icons, and our picks have a gold ring.' : 'Only places inside the ZIP are shown.'}`,
    } : null,
  };
}

/** The homepage map's opening frame: the ZIP's [west, south, east, north] grown to take in every lot for sale, with a
 * small margin (about half a mile) so a lot at the edge is not drawn half off the map. */
function lotView(b: number[], lots: { geometry: { coordinates: [number, number] } }[]) {
  const m = 0.008;
  return lots.reduce((v, { geometry: { coordinates: [x, y] } }) => [Math.min(v[0], x - m), Math.min(v[1], y - m), Math.max(v[2], x + m), Math.max(v[3], y + m)], b)
    .map((n) => +n.toFixed(4));
}
