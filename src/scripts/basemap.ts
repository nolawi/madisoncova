// Shared MapLibre setup: a base map (OpenFreeMap streets, USGS topo, or a simple offline map built from
// this site's own public-domain context layers), plus county line, park boundary, roads, streams and
// community names. Page scripts add their own data layers through `overlays`, which runs again after
// every base-map switch because MapLibre drops custom layers when the style changes.

type BaseKind = 'streets' | 'topo' | 'simple';

interface MapOptions {
  container: HTMLElement;
  base: string; // site BASE_URL
  bounds?: [number, number, number, number];
  attribution?: string;
  overlays?: (map: any) => void;
  /** Hide community labels (pages that only need the outline). */
  quiet?: boolean;
  /** Extra MapLibre Map options (for example cooperativeGestures on the homepage). */
  mapOptions?: Record<string, unknown>;
}

const OFM = 'https://tiles.openfreemap.org/styles/';
const USGS_TOPO = 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/{z}/{y}/{x}';
const GLYPHS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';
const PREF_KEY = 'mc-basemap';
const COUNTY_BOUNDS: [number, number, number, number] = [-78.441, 38.231, -78.096, 38.582];

/** Dark when the header toggle chose dark, or when no choice is saved and the device prefers dark. */
export const isDark = () => {
  const chosen = typeof document !== 'undefined' ? document.documentElement.dataset.theme : undefined;
  if (chosen === 'light' || chosen === 'dark') return chosen === 'dark';
  return typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches;
};

function palette(dark: boolean) {
  return dark
    ? { bg: '#1b201d', water: '#29465c', park: '#2c4a33', parkLine: '#7fb08a', road: '#59625d', road2: '#6f7a74', county: '#e8ebe7', text: '#e8ebe7', halo: '#1b201d' }
    : { bg: '#f3f1ea', water: '#a9cbe0', park: '#d7e8cf', parkLine: '#3f7a4c', road: '#d6d2c7', road2: '#b9b3a4', county: '#1d2421', text: '#1d2421', halo: '#ffffff' };
}

/** Context layers drawn on top of any base map. `full` adds roads, streams and water for the simple map. */
function contextLayers(dark: boolean, full: boolean, quiet = false): any[] {
  const c = palette(dark);
  const L: any[] = [];
  if (full) {
    L.push(
      { id: 'ctx-park', type: 'fill', source: 'ctx', filter: ['==', ['get', 'layer'], 'park'], paint: { 'fill-color': c.park, 'fill-opacity': 0.8 } },
      { id: 'ctx-water', type: 'fill', source: 'ctx', filter: ['==', ['get', 'layer'], 'water'], paint: { 'fill-color': c.water } },
      { id: 'ctx-stream', type: 'line', source: 'ctx', filter: ['==', ['get', 'layer'], 'stream'], paint: { 'line-color': c.water, 'line-width': ['case', ['==', ['get', 'rank'], 1], 1.8, 0.9] } },
      { id: 'ctx-road-local', type: 'line', source: 'ctx', minzoom: 11, filter: ['all', ['==', ['get', 'layer'], 'road'], ['==', ['get', 'class'], 'local']], paint: { 'line-color': c.road, 'line-width': 1 } },
      { id: 'ctx-road-main', type: 'line', source: 'ctx', filter: ['all', ['==', ['get', 'layer'], 'road'], ['!=', ['get', 'class'], 'local']], paint: { 'line-color': c.road2, 'line-width': 2 } },
      { id: 'ctx-road-label', type: 'symbol', source: 'ctx', minzoom: 11, filter: ['==', ['get', 'layer'], 'road'], layout: { 'symbol-placement': 'line', 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 10 }, paint: { 'text-color': c.text, 'text-halo-color': c.halo, 'text-halo-width': 1.2 } },
      { id: 'ctx-stream-label', type: 'symbol', source: 'ctx', minzoom: 11, filter: ['all', ['==', ['get', 'layer'], 'stream'], ['==', ['get', 'rank'], 1]], layout: { 'symbol-placement': 'line', 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Italic'], 'text-size': 11 }, paint: { 'text-color': dark ? '#9cc3dd' : '#2b5f80', 'text-halo-color': c.halo, 'text-halo-width': 1.2 } },
    );
  }
  L.push(
    { id: 'ctx-park-line', type: 'line', source: 'ctx', filter: ['==', ['get', 'layer'], 'park'], paint: { 'line-color': c.parkLine, 'line-width': 1.5, 'line-dasharray': [3, 2] } },
    { id: 'ctx-county', type: 'line', source: 'ctx', filter: ['==', ['get', 'layer'], 'county'], paint: { 'line-color': c.county, 'line-width': 2.2, 'line-opacity': 0.85 } },
  );
  if (!quiet) {
    L.push({ id: 'ctx-community', type: 'symbol', source: 'ctx', filter: ['==', ['get', 'layer'], 'community'],
      layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': ['interpolate', ['linear'], ['zoom'], 9, 10, 13, 13], 'text-variable-anchor': ['top', 'bottom', 'left', 'right'], 'text-radial-offset': 0.4 },
      paint: { 'text-color': c.text, 'text-halo-color': c.halo, 'text-halo-width': 1.5 } });
  }
  return L;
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

async function buildStyle(kind: BaseKind, base: string, dark: boolean, quiet = false): Promise<any> {
  const ctx = { type: 'geojson', data: `${base}data/context.geojson`, attribution: 'Census TIGER/Line, USGS GNIS' };
  const c = palette(dark);
  if (kind === 'streets') {
    const style = await fetchJson(`${OFM}${dark ? 'dark' : 'positron'}`);
    style.sources = { ...style.sources, ctx };
    style.layers = [...style.layers, ...contextLayers(dark, false, true)];
    return style;
  }
  if (kind === 'topo') {
    return {
      version: 8, glyphs: GLYPHS,
      sources: { topo: { type: 'raster', tiles: [USGS_TOPO], tileSize: 256, maxzoom: 16, attribution: 'USGS The National Map' }, ctx },
      layers: [{ id: 'bg', type: 'background', paint: { 'background-color': c.bg } }, { id: 'topo', type: 'raster', source: 'topo', paint: dark ? { 'raster-brightness-max': 0.7, 'raster-saturation': -0.3 } : {} }, ...contextLayers(dark, false, quiet)],
    };
  }
  return { version: 8, glyphs: GLYPHS, sources: { ctx }, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': c.bg } }, ...contextLayers(dark, true, quiet)] };
}

function readPref(): BaseKind | null {
  try { const v = localStorage.getItem(PREF_KEY); return v === 'streets' || v === 'topo' || v === 'simple' ? v : null; } catch { return null; }
}
function writePref(v: BaseKind) { try { localStorage.setItem(PREF_KEY, v); } catch { /* storage unavailable */ } }

/** Creates a map with a base-map switcher. Resolves once the first style has loaded. */
export async function createMap(opts: MapOptions): Promise<any> {
  const maplibregl = (await import('maplibre-gl')).default;
  await import('maplibre-gl/dist/maplibre-gl.css');
  const dark = isDark();
  let kind: BaseKind = readPref() ?? 'streets';
  let style: any;
  try { style = await buildStyle(kind, opts.base, dark, opts.quiet); } catch { kind = 'simple'; style = await buildStyle('simple', opts.base, dark, opts.quiet); }
  const map = new maplibregl.Map({
    container: opts.container,
    style,
    bounds: opts.bounds ?? COUNTY_BOUNDS,
    fitBoundsOptions: { padding: 12 },
    attributionControl: { compact: true, customAttribution: opts.attribution },
    ...opts.mapOptions,
  });
  (map as any).__maplibregl = maplibregl;
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }));
  map.addControl(new maplibregl.ScaleControl({ unit: 'imperial' }));
  map.addControl(new BaseSwitcher(kind, async (next) => {
    try { map.setStyle(await buildStyle(next, opts.base, dark, opts.quiet)); writePref(next); return true; } catch { return false; }
  }), 'top-left');
  // If the streets tiles fail (blocked network, outage), fall back to the simple map once.
  let fellBack = false;
  map.on('error', (e: any) => {
    const src = e?.sourceId ?? e?.source?.id;
    if (!fellBack && kind !== 'simple' && src && src !== 'ctx' && !String(src).startsWith('mc-')) {
      fellBack = true;
      buildStyle('simple', opts.base, dark, opts.quiet).then((s) => map.setStyle(s)).catch(() => undefined);
    }
  });
  // Overlays must be added again after every style change; they check for their own sources first.
  map.on('style.load', () => opts.overlays?.(map));
  await new Promise<void>((resolve) => {
    if (map.loaded()) resolve();
    else void map.once('load', () => resolve());
  });
  opts.overlays?.(map);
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
