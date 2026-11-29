import type { Transaction } from '../lib/filters';

export async function initSalesMap(): Promise<void> {
  const el = document.getElementById('sales-map');
  const dataEl = document.getElementById('sales-geo');
  if (!el || !dataEl) return;
  const geo = JSON.parse(dataEl.textContent || 'null');
  if (!geo) return;
  const maplibregl = (await import('maplibre-gl')).default;
  await import('maplibre-gl/dist/maplibre-gl.css');
  const dark = matchMedia('(prefers-color-scheme: dark)').matches;
  const map = new maplibregl.Map({
    container: el,
    style: { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': dark ? '#1b201d' : '#f3f1ea' } }] },
    bounds: [-78.441, 38.231, -78.096, 38.582],
    attributionControl: { compact: true, customAttribution: 'Parcels: VGIN/VDEM' },
  });
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }));
  map.on('load', () => {
    map.addSource('sold', { type: 'geojson', data: geo });
    map.addLayer({ id: 'sold-fill', type: 'fill', source: 'sold', paint: { 'fill-color': dark ? '#8cc79a' : '#2f5d3a', 'fill-opacity': 0.55 } });
    map.addLayer({ id: 'sold-line', type: 'line', source: 'sold', paint: { 'line-color': dark ? '#e8ebe7' : '#1d2421', 'line-width': 0.8 } });
    document.addEventListener('sales:filtered', (e) => {
      const ids = (e as CustomEvent<Transaction[]>).detail.map((t) => t.id);
      map.setFilter('sold-fill', ['in', ['get', 'tx'], ['literal', ids]]);
      map.setFilter('sold-line', ['in', ['get', 'tx'], ['literal', ids]]);
    });
    map.on('click', 'sold-fill', (e) => {
      const f = e.features?.[0];
      if (!f) return;
      const row = document.querySelector(`tr[data-id="${f.properties!.tx}"]`) as HTMLElement | null;
      new maplibregl.Popup().setLngLat(e.lngLat).setText(`Parcel ${f.properties!.id}`).addTo(map);
      row?.scrollIntoView({ block: 'center' });
    });
  });
}
