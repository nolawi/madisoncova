// The look of every map: colors, the three base styles (streets, topographic, simple) and the shared layers drawn on
// them (park, county lines, roads, streams, community names, the ZIP and town outlines). basemap.ts builds the map.

export type BaseKind = 'streets' | 'topo' | 'simple';

/**
 * Shenandoah National Park as federal land: a deep green fill with a light diagonal hatch, so it reads as
 * land nobody can buy or build on, in color and in greyscale. Exported so the legend swatches match the map.
 */
export const PARK = {
  light: { fill: '#2f5d3a', opacity: 0.38, swatch: '#a9b9a7', line: '#2f5d3a', hatch: [255, 255, 255, 150] },
  dark: { fill: '#7fb08a', opacity: 0.28, swatch: '#37483c', line: '#9cc9a6', hatch: [20, 30, 24, 170] },
} as const;
export const PARK_HATCH = 'park-hatch';

/**
 * The land toward the Blue Ridge, from data/published/areas.geojson (`ridge`): a soft warm tint
 * in the same orange as that area's sales, so it reads as "where we point you", not as a boundary.
 */
export const WEST = {
  light: { fill: '#e8955a', opacity: 0.2, swatch: '#f1dfcd' },
  dark: { fill: '#f0a35e', opacity: 0.11, swatch: '#322e24' },
} as const;

/** Sold parcels by area: toward the Blue Ridge, the rest of ZIP 22727, outside it. The map and its legend both read this. */
export const SALE = {
  west: { light: '#c2410c', dark: '#f0a35e' },
  zip: { light: '#e8955a', dark: '#b9734a' },
  other: { light: '#8a8f8b', dark: '#7d847f' },
} as const;

const OFM = 'https://tiles.openfreemap.org/styles/';
const USGS_TOPO = 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/{z}/{y}/{x}';
const GLYPHS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';

function palette(dark: boolean) {
  return dark
    ? { bg: '#1b201d', water: '#29465c', road: '#59625d', road2: '#6f7a74', county: '#e8ebe7', text: '#e8ebe7', halo: '#1b201d' }
    : { bg: '#f3f1ea', water: '#a9cbe0', road: '#d6d2c7', road2: '#b9b3a4', county: '#1d2421', text: '#1d2421', halo: '#ffffff' };
}

const isPark = ['==', ['get', 'layer'], 'park'];

/** The park fill and hatch, drawn under every road, label and data layer on all three base maps. */
function parkFill(dark: boolean): any[] {
  const p = dark ? PARK.dark : PARK.light;
  return [
    { id: 'ctx-park', type: 'fill', source: 'ctx', filter: isPark, paint: { 'fill-color': p.fill, 'fill-opacity': p.opacity } },
    { id: 'ctx-park-hatch', type: 'fill', source: 'ctx', filter: isPark, paint: { 'fill-pattern': PARK_HATCH } },
  ];
}

/** The park's firm edge and, from zoom 10, its name on the shaded area. */
function parkEdge(dark: boolean, label?: string): any[] {
  const p = dark ? PARK.dark : PARK.light;
  const c = palette(dark);
  return [
    { id: 'ctx-park-line', type: 'line', source: 'ctx', filter: isPark, paint: { 'line-color': p.line, 'line-width': 1.6 } },
    { id: 'ctx-park-label', type: 'symbol', source: 'ctx', minzoom: 10, filter: isPark,
      layout: { 'symbol-placement': 'point', 'text-field': label || ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 12, 'text-max-width': 9 },
      paint: { 'text-color': dark ? '#cfe6d4' : '#1f3f27', 'text-halo-color': c.halo, 'text-halo-width': 1.5 } },
  ];
}

/** An 8 px diagonal hatch for the park, made on request because MapLibre asks for missing images by name. */
export function hatchImage(dark: boolean) {
  const size = 8, data = new Uint8Array(size * size * 4);
  const rgba = dark ? PARK.dark.hatch : PARK.light.hatch;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    if ((x + y) % size > 1) continue;
    data.set(rgba, (y * size + x) * 4);
  }
  return { width: size, height: size, data };
}

/** Context layers drawn on top of any base map. `full` adds roads, streams and water for the simple map. */
function contextLayers(dark: boolean, full: boolean, quiet = false, parkLabel?: string): any[] {
  const c = palette(dark);
  const L: any[] = [];
  if (full) {
    L.push(
      ...parkFill(dark),
      { id: 'ctx-water', type: 'fill', source: 'ctx', filter: ['==', ['get', 'layer'], 'water'], paint: { 'fill-color': c.water } },
      { id: 'ctx-stream', type: 'line', source: 'ctx', filter: ['==', ['get', 'layer'], 'stream'], paint: { 'line-color': c.water, 'line-width': ['case', ['==', ['get', 'rank'], 1], 1.8, 0.9] } },
      { id: 'ctx-road-local', type: 'line', source: 'ctx', minzoom: 11, filter: ['all', ['==', ['get', 'layer'], 'road'], ['==', ['get', 'class'], 'local']], paint: { 'line-color': c.road, 'line-width': 1 } },
      { id: 'ctx-road-main', type: 'line', source: 'ctx', filter: ['all', ['==', ['get', 'layer'], 'road'], ['!=', ['get', 'class'], 'local']], paint: { 'line-color': c.road2, 'line-width': 2 } },
      { id: 'ctx-road-label', type: 'symbol', source: 'ctx', minzoom: 11, filter: ['==', ['get', 'layer'], 'road'], layout: { 'symbol-placement': 'line', 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 10 }, paint: { 'text-color': c.text, 'text-halo-color': c.halo, 'text-halo-width': 1.2 } },
      { id: 'ctx-stream-label', type: 'symbol', source: 'ctx', minzoom: 11, filter: ['all', ['==', ['get', 'layer'], 'stream'], ['==', ['get', 'rank'], 1]], layout: { 'symbol-placement': 'line', 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Italic'], 'text-size': 11 }, paint: { 'text-color': dark ? '#9cc3dd' : '#2b5f80', 'text-halo-color': c.halo, 'text-halo-width': 1.2 } },
    );
  }
  L.push(
    ...parkEdge(dark, parkLabel),
    { id: 'ctx-county', type: 'line', source: 'ctx', filter: ['==', ['get', 'layer'], 'county'], paint: { 'line-color': c.county, 'line-width': 2.2, 'line-opacity': 0.85 } },
  );
  if (!quiet) {
    L.push({ id: 'ctx-community', type: 'symbol', source: 'ctx', filter: ['==', ['get', 'layer'], 'community'],
      layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': ['interpolate', ['linear'], ['zoom'], 9, 10, 13, 13], 'text-variable-anchor': ['top', 'bottom', 'left', 'right'], 'text-radial-offset': 0.4 },
      paint: { 'text-color': c.text, 'text-halo-color': c.halo, 'text-halo-width': 1.5 } });
  }
  // Which side of a county line is which: "Madison County" and "Rappahannock County" either side of it.
  // Last in the list so it is placed before community names and wins when they collide.
  L.push({ id: 'ctx-county-label', type: 'symbol', source: 'ctx', minzoom: 9.5, filter: ['==', ['get', 'layer'], 'county-label'],
    layout: { 'text-field': ['upcase', ['get', 'name']], 'text-font': ['Noto Sans Regular'], 'text-size': 11, 'text-letter-spacing': 0.12, 'text-max-width': 8 },
    paint: { 'text-color': c.text, 'text-opacity': 0.75, 'text-halo-color': c.halo, 'text-halo-width': 1.5 } });
  return L;
}

/** The ZIP 22727 outline (dashed) and the town limits (shaded), with labels; added once per style. */
export function focusOverlay(map: any, base: string, dark: boolean) {
  const c = dark ? { zip: '#9fd4ab', town: '#e2b86b', text: '#e8ebe7', halo: '#1b201d' } : { zip: '#2f6b3f', town: '#9a5b00', text: '#1d2421', halo: '#ffffff' };
  ensureSource(map, 'mc-areas', { type: 'geojson', data: `${base}data/areas.geojson`, attribution: 'Census ZCTA and TIGER/Line' });
  // The tint marks where we point you: one region toward the Blue Ridge, from the ZIP to the park and over the county
  // line to Sperryville and Stanardsville, all the land between included (`ridge`, data/manual/areas.yaml).
  const zip = ['==', ['get', 'layer'], 'zip'], town = ['==', ['get', 'layer'], 'town'], west = ['==', ['get', 'layer'], 'ridge'];
  const w = dark ? WEST.dark : WEST.light;
  // Under the park: national park land inside these areas is not for sale, so it keeps its own shading.
  ensureLayer(map, { id: 'mc-west-fill', type: 'fill', source: 'mc-areas', filter: west, paint: { 'fill-color': w.fill, 'fill-opacity': w.opacity } }, 'ctx-park');
  ensureLayer(map, { id: 'mc-town-fill', type: 'fill', source: 'mc-areas', filter: town, paint: { 'fill-color': c.town, 'fill-opacity': 0.14 } });
  ensureLayer(map, { id: 'mc-town-line', type: 'line', source: 'mc-areas', filter: town, paint: { 'line-color': c.town, 'line-width': 1.6 } });
  ensureLayer(map, { id: 'mc-zip-line', type: 'line', source: 'mc-areas', filter: zip, paint: { 'line-color': c.zip, 'line-width': 2.4, 'line-dasharray': [4, 2] } });
  ensureLayer(map, { id: 'mc-zip-label', type: 'symbol', source: 'mc-areas', filter: zip, layout: { 'symbol-placement': 'line', 'symbol-spacing': 320, 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 11, 'text-offset': [0, -0.8] }, paint: { 'text-color': c.zip, 'text-halo-color': c.halo, 'text-halo-width': 1.5 } });
  ensureLayer(map, { id: 'mc-town-label', type: 'symbol', source: 'mc-areas', filter: town, minzoom: 11, layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 11 }, paint: { 'text-color': c.text, 'text-halo-color': c.halo, 'text-halo-width': 1.5 } });
}

export async function fetchJson(url: string, ms = 6000): Promise<any> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal });
    if (!r.ok) throw new Error(String(r.status));
    return await r.json();
  } finally { clearTimeout(t); }
}

export async function buildStyle(kind: BaseKind, base: string, dark: boolean, quiet = false, parkLabel?: string): Promise<any> {
  const ctx = { type: 'geojson', data: `${base}data/context.geojson`, attribution: 'Census TIGER/Line, USGS GNIS' };
  const c = palette(dark);
  if (kind === 'streets') {
    const style = await fetchJson(`${OFM}${dark ? 'dark' : 'positron'}`);
    style.sources = { ...style.sources, ctx };
    // The park goes under the street map's roads and labels, so they stay readable on top of the shading.
    const firstSymbol = style.layers.findIndex((l: any) => l.type === 'symbol');
    const at = firstSymbol < 0 ? style.layers.length : firstSymbol;
    style.layers = [...style.layers.slice(0, at), ...parkFill(dark), ...style.layers.slice(at), ...contextLayers(dark, false, true, parkLabel)];
    return style;
  }
  if (kind === 'topo') {
    return {
      version: 8, glyphs: GLYPHS,
      sources: { topo: { type: 'raster', tiles: [USGS_TOPO], tileSize: 256, maxzoom: 16, attribution: 'USGS The National Map' }, ctx },
      layers: [{ id: 'bg', type: 'background', paint: { 'background-color': c.bg } }, { id: 'topo', type: 'raster', source: 'topo', paint: dark ? { 'raster-brightness-max': 0.7, 'raster-saturation': -0.3 } : {} }, ...parkFill(dark), ...contextLayers(dark, false, quiet, parkLabel)],
    };
  }
  return { version: 8, glyphs: GLYPHS, sources: { ctx }, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': c.bg } }, ...contextLayers(dark, true, quiet, parkLabel)] };
}

/** Adds a source once (overlays run again after every base-map switch). */
export function ensureSource(map: any, id: string, src: any) { if (!map.getSource(id)) map.addSource(id, src); }
/** Adds a layer once. */
export function ensureLayer(map: any, layer: any, before?: string) { if (!map.getLayer(layer.id)) map.addLayer(layer, before && map.getLayer(before) ? before : undefined); }
