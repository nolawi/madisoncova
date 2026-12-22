// What every map shares (issue #143): the ZIP 22727 frame the maps open on, the outlines drawn on top, the area of
// any point, and the words for the legend line under each map. Read at build time from data/published/areas.*.
import { load, loadGeo, regionCounties } from '../data';
import { areaOf, bbox } from '../figures/areas';
import { fmtN, listNames } from '../figures/format';
import { REGISTRY } from '../site/sections';
import { PARK, WEST } from '../../scripts/basemap';

type AreaId = 'town' | 'west' | 'east' | 'other';

/** The focus outlines and frame, or null when the area files are not built yet (the maps then open on the county). */
export function mapFocus() {
  const areas = load('areas');
  const fc = loadGeo('areas');
  const zip = fc?.features.find((f) => f.properties.layer === 'zip');
  const town = fc?.features.find((f) => f.properties.layer === 'town');
  // The one tinted region: toward the Blue Ridge from the ZIP to the national park and over the county line to the
  // places past it (Sperryville, Stanardsville), all the land between included (data/manual/areas.yaml `ridge`).
  const ridge = fc?.features.find((f) => f.properties.layer === 'ridge');
  const places = regionCounties().filter((c) => c.role === 'edge' && c.place).map((c) => c.place!);
  if (!areas || !zip || !town) return null;
  const outlines = { zip: zip.geometry, town: town.geometry, centerLon: areas.meta.center.lon };
  const name = (id: AreaId) => areas.meta.areas.find((a) => a.id === id)!.name;
  const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
  const acres = Math.round(Number(ridge?.properties.acres ?? 0) / 1000) * 1000;
  const reach = `from ZIP ${areas.meta.zip} to the national park${places.length ? `, reaching ${listNames(places)}` : ''}`;
  return {
    zip: areas.meta.zip,
    /** [west, south, east, north] of the ZIP outline, for the maps' opening view. */
    bounds: bbox(zip.geometry),
    names: { town: name('town'), west: name('west'), east: name('east'), other: name('other') },
    areaOf: (lon: number, lat: number): AreaId => areaOf(outlines, lon, lat),
    legend: `Centered on ZIP ${areas.meta.zip} (dashed outline), with the ${name('town')} limits shaded${ridge ? ` and the land ${lowerFirst(name('west'))} tinted orange, ${reach}` : ''}. Zoom out for the rest of Madison County.`,
    /** The tinted region toward the Blue Ridge (#102), one shape across county lines; null before it is built. */
    west: ridge ? {
      label: name('west'), acres, color: WEST.light.swatch, darkColor: WEST.dark.swatch,
      /** "Toward the Blue Ridge, tinted: about 212,000 acres from ZIP 22727 to the national park, reaching Sperryville and Stanardsville". */
      text: `${name('west')}, tinted: about ${fmtN(acres)} acres ${reach}`,
    } : null,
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
