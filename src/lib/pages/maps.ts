// What every map shares (issue #143): the ZIP 22727 frame the maps open on, the outlines drawn on top, the area of
// any point, and the words for the legend line under each map. Read at build time from data/published/areas.*.
import { load, loadGeo } from '../data';
import { areaOf, bbox } from '../figures/areas';
import { REGISTRY } from '../site/sections';
import { PARK } from '../../scripts/basemap';

type AreaId = 'town' | 'west' | 'east' | 'other';

/** The focus outlines and frame, or null when the area files are not built yet (the maps then open on the county). */
export function mapFocus() {
  const areas = load('areas');
  const fc = loadGeo('areas');
  const zip = fc?.features.find((f) => f.properties.layer === 'zip');
  const town = fc?.features.find((f) => f.properties.layer === 'town');
  if (!areas || !zip || !town) return null;
  const outlines = { zip: zip.geometry, town: town.geometry, centerLon: areas.meta.center.lon };
  const name = (id: AreaId) => areas.meta.areas.find((a) => a.id === id)!.name;
  return {
    zip: areas.meta.zip,
    /** [west, south, east, north] of the ZIP outline, for the maps' opening view. */
    bounds: bbox(zip.geometry),
    names: { town: name('town'), west: name('west'), east: name('east'), other: name('other') },
    areaOf: (lon: number, lat: number): AreaId => areaOf(outlines, lon, lat),
    legend: `Centered on ZIP ${areas.meta.zip} (dashed outline), with the ${name('town')} limits shaded. Zoom out for the rest of Madison County.`,
  };
}

/** Tags each point feature with its area (`ar`) so the map scripts can weight or filter without more data. */
export function tagPoints<F extends { properties: Record<string, unknown>; geometry: { coordinates: (number | undefined)[] } }>(
  focus: ReturnType<typeof mapFocus>, features: F[],
): (F & { properties: F['properties'] & { ar: AreaId } })[] {
  return features.map((f) => ({ ...f, properties: { ...f.properties, ar: focus ? focus.areaOf(f.geometry.coordinates[0]!, f.geometry.coordinates[1]!) : 'other' } }));
}

/**
 * Shenandoah National Park as federal land (#225): the label drawn on the shaded area and the legend line under the
 * maps, from src/content/sections.yaml, with swatch colors that match the map's fill.
 */
export function parkKey() {
  const { label, legend } = REGISTRY.maps.park;
  // The swatch is the fill as it looks on the map (blended over the base), not the raw fill color.
  return { label, legend, color: PARK.light.swatch, darkColor: PARK.dark.swatch };
}
