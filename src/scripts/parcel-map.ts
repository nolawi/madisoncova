// The parcel page's map: parcel outlines, flood zones and the selected parcel (or the pin of a lot with no outline).
import { createMap, ensureLayer, ensureSource, isDark } from './basemap';

/** Where a parcel is, its acres, and whether the parcel layer has its outline. */
interface Spot { c: [number, number]; a: number | null; outline: boolean }
interface Options {
  el: HTMLElement;
  key: HTMLElement | null;
  base: string;
  bbox: [number, number, number, number];
  pins: { id: string; at: [number, number] }[];
  find: (id: string) => Spot | null;
}

export function parcelMap({ el, key, base, bbox, pins, find }: Options) {
  let map: any = null;
  let current = '';

  /** Show the map (loading it the first time) and move to a parcel. */
  async function show(id: string) {
    el.hidden = false;
    if (key) key.hidden = false;
    current = id;
    const dark = isDark();
    const select = () => {
      if (!map.getLayer('mc-sel-fill')) return;
      map.setFilter('mc-sel-fill', ['==', ['get', 'id'], current]);
      map.setFilter('mc-sel-line', ['==', ['get', 'id'], current]);
      map.setFilter('mc-pin', ['==', ['get', 'id'], current]);
    };
    const fly = () => {
      const r = find(current)!;
      // A pin lot (no parcel outline) opens a little wider, since the pin may be only the listing's rough location.
      map.flyTo({ center: r.c, zoom: !r.outline ? 14 : r.a && r.a > 200 ? 13 : r.a && r.a > 20 ? 14.5 : 16 });
    };
    if (map) { select(); fly(); return; }
    map = await createMap({
      container: el,
      base,
      bounds: bbox,
      quiet: true,
      attribution: 'Parcels: VGIN/VDEM · Flood: FEMA NFHL',
      overlays: (m) => {
        ensureSource(m, 'mc-parcels', { type: 'geojson', data: `${base}data/parcels.geojson` });
        ensureSource(m, 'mc-flood', { type: 'geojson', data: `${base}data/flood.geojson` });
        ensureLayer(m, { id: 'mc-flood', type: 'fill', source: 'mc-flood', paint: { 'fill-color': '#2b6cb0', 'fill-opacity': 0.35 } });
        ensureLayer(m, { id: 'mc-parcel-line', type: 'line', source: 'mc-parcels', minzoom: 12, paint: { 'line-color': dark ? '#9aa39d' : '#5d6862', 'line-width': 0.6 } });
        ensureLayer(m, { id: 'mc-sel-fill', type: 'fill', source: 'mc-parcels', paint: { 'fill-color': '#c2410c', 'fill-opacity': 0.3 }, filter: ['==', ['get', 'id'], ''] });
        ensureLayer(m, { id: 'mc-sel-line', type: 'line', source: 'mc-parcels', paint: { 'line-color': '#c2410c', 'line-width': 4 }, filter: ['==', ['get', 'id'], ''] });
        // Lots over the county line (#235) have no parcel outline: an orange dot at the parcel's middle or the listing's map pin.
        ensureSource(m, 'mc-pins', { type: 'geojson', data: { type: 'FeatureCollection', features: pins.map(({ id, at }) => ({ type: 'Feature', properties: { id }, geometry: { type: 'Point', coordinates: at } })) } });
        ensureLayer(m, { id: 'mc-pin', type: 'circle', source: 'mc-pins', paint: { 'circle-radius': 9, 'circle-color': '#c2410c', 'circle-opacity': 0.85, 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2 }, filter: ['==', ['get', 'id'], ''] });
        if (map) select();
      },
    });
    select();
    fly();
  }

  function hide() {
    el.hidden = true;
    if (key) key.hidden = true;
  }

  return { show, hide };
}
