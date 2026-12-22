// Shared MapLibre setup: a base map (OpenFreeMap streets, USGS topo, or a simple offline map built from
// this site's own public-domain context layers), plus county lines (with each county's name facing its
// neighbor's across the line, #232), park boundary, roads, streams and community names. Page scripts add their own data layers through `overlays`, which runs again after
// every base-map switch because MapLibre drops custom layers when the style changes. With `focus`, the map opens
// on ZIP 22727 (the container's data-bounds, set at build time from data/published/areas.geojson) and draws the
// ZIP outline and the Town of Madison limits under the page's own layers (issue #143).

type BaseKind = 'streets' | 'topo' | 'simple';

interface MapOptions {
  container: HTMLElement;
  base: string; // site BASE_URL
  bounds?: [number, number, number, number];
  attribution?: string;
  overlays?: (map: any) => void;
  /** Hide community labels (pages that only need the outline). */
  quiet?: boolean;
  /** Open on the container's data-bounds and draw the ZIP 22727 and town outlines (issue #143). */
  focus?: boolean;
  /** Extra MapLibre Map options (for example cooperativeGestures on the homepage). */
  mapOptions?: Record<string, unknown>;
}

/**
 * Shenandoah National Park as federal land (#225): a deep green fill with a light diagonal hatch, so it reads as
 * land nobody can buy or build on, in color and in greyscale. Exported so the legend swatches match the map.
 */
export const PARK = {
  light: { fill: '#2f5d3a', opacity: 0.38, swatch: '#a9b9a7', line: '#2f5d3a', hatch: [255, 255, 255, 150] },
  dark: { fill: '#7fb08a', opacity: 0.28, swatch: '#37483c', line: '#9cc9a6', hatch: [20, 30, 24, 170] },
} as const;
const PARK_HATCH = 'park-hatch';

/**
 * The land toward the Blue Ridge (#102), from data/published/areas.geojson (`ridge`): a soft warm tint
 * in the same orange as that area's sales, so it reads as "where we point you", not as a boundary.
 */
export const WEST = {
  light: { fill: '#e8955a', opacity: 0.2, swatch: '#f1dfcd' },
  dark: { fill: '#f0a35e', opacity: 0.11, swatch: '#322e24' },
} as const;

const OFM = 'https://tiles.openfreemap.org/styles/';
const USGS_TOPO = 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/{z}/{y}/{x}';
const GLYPHS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';
const PREF_KEY = 'mc-basemap';
// The farthest out any map may zoom: about one level closer than the zoom that fits all of Virginia (#184).
const VIRGINIA_BOUNDS: [number, number, number, number] = [-83.68, 36.54, -75.24, 39.47];
const ZOOM_OUT_STEP_IN = 0.75;

/** Dark when the header toggle chose dark, or when no choice is saved and the device prefers dark. */
export const isDark = () => {
  const chosen = typeof document !== 'undefined' ? document.documentElement.dataset.theme : undefined;
  if (chosen === 'light' || chosen === 'dark') return chosen === 'dark';
  return typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches;
};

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
function hatchImage(dark: boolean) {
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
  // Which side of a county line is which (#232): "Madison County" and "Rappahannock County" either side of it.
  // Last in the list so it is placed before community names and wins when they collide.
  L.push({ id: 'ctx-county-label', type: 'symbol', source: 'ctx', minzoom: 9.5, filter: ['==', ['get', 'layer'], 'county-label'],
    layout: { 'text-field': ['upcase', ['get', 'name']], 'text-font': ['Noto Sans Regular'], 'text-size': 11, 'text-letter-spacing': 0.12, 'text-max-width': 8 },
    paint: { 'text-color': c.text, 'text-opacity': 0.75, 'text-halo-color': c.halo, 'text-halo-width': 1.5 } });
  return L;
}

/** The ZIP 22727 outline (dashed) and the town limits (shaded), with labels; added once per style. */
function focusOverlay(map: any, base: string, dark: boolean) {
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

/**
 * The home county's [west, south, east, north] from data/published/context.geojson's `bbox` (#233), for a map that is
 * given no start view. Counties are listed in pipeline/sources.yaml `region`; the maps can pan to all of them.
 */
async function homeBounds(base: string): Promise<[number, number, number, number] | undefined> {
  try {
    const b = (await fetchJson(`${base}data/context.geojson`))?.bbox;
    return Array.isArray(b) && b.length === 4 && b.every(Number.isFinite) ? b as [number, number, number, number] : undefined;
  } catch { return undefined; }
}

/** [west, south, east, north] from a container's data-bounds ("w,s,e,n"), or null. */
function dataBounds(el: HTMLElement): [number, number, number, number] | null {
  const b = (el.dataset.bounds ?? '').split(',').map(Number);
  return b.length === 4 && b.every(Number.isFinite) ? (b as [number, number, number, number]) : null;
}

async function fetchJson(url: string, ms = 6000): Promise<any> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal });
    if (!r.ok) throw new Error(String(r.status));
    return await r.json();
  } finally { clearTimeout(t); }
}

async function buildStyle(kind: BaseKind, base: string, dark: boolean, quiet = false, parkLabel?: string): Promise<any> {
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

function readPref(): BaseKind | null {
  try { const v = localStorage.getItem(PREF_KEY); return v === 'streets' || v === 'topo' || v === 'simple' ? v : null; } catch { return null; }
}
function writePref(v: BaseKind) { try { localStorage.setItem(PREF_KEY, v); } catch { /* storage unavailable */ } }

/** Creates a map with a base-map switcher. Resolves once the first style has loaded. */
export async function createMap(opts: MapOptions): Promise<any> {
  const maplibregl = await import('maplibre-gl');
  await import('maplibre-gl/dist/maplibre-gl.css');
  // MapLibre 6 loads its worker from a file next to its own bundle, which the build does not emit on its own; without
  // it no GeoJSON or vector tile ever draws. Point it at the worker the build ships as an asset.
  maplibregl.setWorkerUrl((await import('maplibre-gl/dist/maplibre-gl-worker.mjs?url')).default);
  const dark = isDark();
  // The park's label on the map, from the page's wording (src/content/sections.yaml, maps.park.label) when given.
  const parkLabel = opts.container.dataset.parkLabel || undefined;
  let kind: BaseKind = readPref() ?? 'streets';
  let style: any;
  try { style = await buildStyle(kind, opts.base, dark, opts.quiet, parkLabel); } catch { kind = 'simple'; style = await buildStyle('simple', opts.base, dark, opts.quiet, parkLabel); }
  const map = new maplibregl.Map({
    container: opts.container,
    style,
    bounds: opts.bounds ?? (opts.focus ? dataBounds(opts.container) : null) ?? await homeBounds(opts.base),
    fitBoundsOptions: { padding: 12 },
    attributionControl: { compact: true, customAttribution: opts.attribution },
    ...opts.mapOptions,
  });
  (map as any).__maplibregl = maplibregl;
  // The park hatch: added with every style so tiles never draw before it exists, and on request as a fallback.
  const addHatch = () => { if (!map.hasImage(PARK_HATCH)) map.addImage(PARK_HATCH, hatchImage(dark)); };
  map.on('styleimagemissing', (e: any) => { if (e.id === PARK_HATCH) addHatch(); });
  map.on('style.load', addHatch);
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }));
  map.addControl(new maplibregl.ScaleControl({ unit: 'imperial' }));
  map.addControl(new BaseSwitcher(kind, async (next) => {
    try { map.setStyle(await buildStyle(next, opts.base, dark, opts.quiet, parkLabel)); writePref(next); return true; } catch { return false; }
  }), 'top-left');
  // If the streets tiles fail (blocked network, outage), fall back to the simple map once.
  let fellBack = false;
  map.on('error', (e: any) => {
    const src = e?.sourceId ?? e?.source?.id;
    if (!fellBack && kind !== 'simple' && src && src !== 'ctx' && !String(src).startsWith('mc-')) {
      fellBack = true;
      buildStyle('simple', opts.base, dark, opts.quiet, parkLabel).then((s) => map.setStyle(s)).catch(() => undefined);
    }
  });
  // Overlays must be added again after every style change; they check for their own sources first.
  const overlays = (m: any) => { if (opts.focus) focusOverlay(m, opts.base, dark); opts.overlays?.(m); };
  map.on('style.load', () => overlays(map));
  await new Promise<void>((resolve) => {
    if (map.loaded()) resolve();
    else void map.once('load', () => resolve());
  });
  overlays(map);
  // Cap zooming out at Virginia; recomputed on resize because the zoom that fits depends on the map's size.
  const capZoom = () => { const z = map.cameraForBounds(VIRGINIA_BOUNDS, { padding: 0 })?.zoom; if (typeof z === 'number') map.setMinZoom(Math.max(0, z + ZOOM_OUT_STEP_IN)); };
  capZoom();
  map.on('resize', capZoom);
  // For the smoke test (#142): the view the map settled on and whether the ZIP outline is drawn, as attributes.
  map.on('idle', () => {
    opts.container.dataset.view = map.getBounds().toArray().flat().map((n: number) => n.toFixed(3)).join(',');
    opts.container.dataset.focus = map.getLayer('mc-zip-line') ? '1' : '0';
  });
  return map;
}

class BaseSwitcher {
  private el?: HTMLDivElement;
  constructor(private current: BaseKind, private onChange: (k: BaseKind) => Promise<boolean>) {}
  onAdd() {
    const el = document.createElement('div');
    el.className = 'maplibregl-ctrl maplibregl-ctrl-group basemap-switch';
    const id = `bm-${Math.random().toString(36).slice(2, 8)}`;
    el.innerHTML = `<label for="${id}">Base map</label><select id="${id}">
      <option value="streets">Streets (OpenStreetMap)</option><option value="topo">Topographic (USGS)</option><option value="simple">Simple</option></select>`;
    const sel = el.querySelector('select')!;
    sel.value = this.current;
    sel.addEventListener('change', () => {
      void (async () => {
        const next = sel.value as BaseKind;
        if (!(await this.onChange(next))) { sel.value = 'simple'; await this.onChange('simple'); }
      })();
    });
    this.el = el;
    return el;
  }
  onRemove() { this.el?.remove(); }
}

/** Adds a source once (overlays run again after every base-map switch). */
export function ensureSource(map: any, id: string, src: any) { if (!map.getSource(id)) map.addSource(id, src); }
/** Adds a layer once. */
export function ensureLayer(map: any, layer: any, before?: string) { if (!map.getLayer(layer.id)) map.addLayer(layer, before && map.getLayer(before) ? before : undefined); }
