// Shared MapLibre setup: opens a map on a base map (OpenFreeMap streets, USGS topo, or a simple offline map built
// from this site's own public-domain context layers) with its switcher and controls. Colors and layers are in
// map-style.ts. Page scripts add their own data layers through `overlays`, which runs again after every base-map
// switch because MapLibre drops custom layers when the style changes. With `focus`, the map opens on ZIP 22727 (the
// container's data-bounds, set at build time from data/published/areas.geojson) and draws the ZIP outline and the Town
// of Madison limits under the page's own layers.

import { buildStyle, fetchJson, focusOverlay, hatchImage, PARK_HATCH, type BaseKind } from './map-style';

// The page scripts' one import for maps.
export { ensureLayer, ensureSource } from './map-style';

interface MapOptions {
  container: HTMLElement;
  base: string; // site BASE_URL
  bounds?: [number, number, number, number];
  attribution?: string;
  overlays?: (map: any) => void;
  /** Hide community labels (pages that only need the outline). */
  quiet?: boolean;
  /** Open on the container's data-bounds and draw the ZIP 22727 and town outlines. */
  focus?: boolean;
  /** Extra MapLibre Map options (for example cooperativeGestures on the homepage). */
  mapOptions?: Record<string, unknown>;
}

const PREF_KEY = 'mc-basemap';
// The farthest out any map may zoom: about one level closer than the zoom that fits all of Virginia.
const VIRGINIA_BOUNDS: [number, number, number, number] = [-83.68, 36.54, -75.24, 39.47];
const ZOOM_OUT_STEP_IN = 0.75;

/** Dark when the header toggle chose dark, or when no choice is saved and the device prefers dark. */
export const isDark = () => {
  const chosen = typeof document !== 'undefined' ? document.documentElement.dataset.theme : undefined;
  if (chosen === 'light' || chosen === 'dark') return chosen === 'dark';
  return typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches;
};

/**
 * The home county's [west, south, east, north] from data/published/context.geojson's `bbox`, for a map that is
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
  // For the map test (tests/maps.mjs): hands the map to a listener, if there is one. Nothing on the site listens.
  opts.container.dispatchEvent(new CustomEvent('mc:map', { bubbles: true, detail: map }));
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
