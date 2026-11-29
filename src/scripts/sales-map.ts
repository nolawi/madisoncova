import type { Transaction } from '../lib/filters';
import { createMap, ensureLayer, ensureSource, isDark } from './basemap';

export async function initSalesMap(): Promise<void> {
  const el = document.getElementById('sales-map');
  const dataEl = document.getElementById('sales-geo');
  if (!el || !dataEl) return;
  const geo = JSON.parse(dataEl.textContent || 'null');
  if (!geo) return;
  const dark = isDark();
  let ids: string[] | null = null;
  let mapRef: any = null;
  document.addEventListener('sales:filtered', (e) => {
    ids = (e as CustomEvent<Transaction[]>).detail.map((t) => t.id);
    if (mapRef) applyFilter(mapRef);
  });
  const applyFilter = (map: any) => {
    if (!ids || !map.getLayer('mc-sold-fill')) return;
    map.setFilter('mc-sold-fill', ['in', ['get', 'tx'], ['literal', ids]]);
    map.setFilter('mc-sold-line', ['in', ['get', 'tx'], ['literal', ids]]);
  };
  const map = await createMap({
    container: el,
    base: el.dataset.base || '/',
    attribution: 'Parcels: VGIN/VDEM',
    overlays: (m) => {
      ensureSource(m, 'mc-sold', { type: 'geojson', data: geo });
      ensureLayer(m, { id: 'mc-sold-fill', type: 'fill', source: 'mc-sold', paint: { 'fill-color': dark ? '#f0a35e' : '#c2410c', 'fill-opacity': 0.55 } });
      ensureLayer(m, { id: 'mc-sold-line', type: 'line', source: 'mc-sold', paint: { 'line-color': dark ? '#fbd3ae' : '#7c2d12', 'line-width': 1 } });
      applyFilter(m);
    },
  });
  mapRef = map;
  applyFilter(map);
  const maplibregl = map.__maplibregl;
  map.on('click', 'mc-sold-fill', (e: any) => {
    const f = e.features?.[0];
    if (!f) return;
    const row = document.querySelector(`tr[data-id="${f.properties.tx}"]`) as HTMLElement | null;
    new maplibregl.Popup().setLngLat(e.lngLat).setText(`Parcel ${f.properties.id}`).addTo(map);
    row?.scrollIntoView({ block: 'center' });
  });
}
