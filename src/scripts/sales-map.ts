import { apply, parseFilters, type Transaction } from '../lib/figures/sales';
import { createMap, ensureLayer, ensureSource, isDark } from './basemap';

/** Sold-parcel fill by area: west of town, rest of ZIP 22727, outside it. The legend in SalesMap.astro uses the same. */
const SALE_COLORS = { light: ['#c2410c', '#e8955a', '#8a8f8b'], dark: ['#f0a35e', '#b9734a', '#7d847f'] } as const;

export async function initSalesMap(): Promise<void> {
  const el = document.getElementById('sales-map');
  const dataEl = document.getElementById('sales-geo');
  if (!el || !dataEl) return;
  const geo = JSON.parse(dataEl.textContent || 'null');
  if (!geo) return;
  const dark = isDark();
  const sales = JSON.parse(document.getElementById('sales-data')?.textContent || '[]') as Transaction[];
  let ids = apply(sales, parseFilters(new URLSearchParams(location.search))).map((sale) => sale.id);
  let mapRef: any = null;
  document.addEventListener('sales:filtered', (e) => {
    ids = (e as CustomEvent<Transaction[]>).detail.map((t) => t.id);
    if (mapRef) applyFilter(mapRef);
  });
  const applyFilter = (map: any) => {
    if (!map.getLayer('mc-sold-fill')) return;
    map.setFilter('mc-sold-fill', ['in', ['get', 'tx'], ['literal', ids]]);
    map.setFilter('mc-sold-line', ['in', ['get', 'tx'], ['literal', ids]]);
  };
  const map = await createMap({
    container: el,
    base: el.dataset.base || '/',
    focus: true,
    attribution: 'Parcels: VGIN/VDEM',
    overlays: (m) => {
      ensureSource(m, 'mc-sold', { type: 'geojson', data: geo });
      // By area (#143): west of town strongest, the rest of ZIP 22727 lighter, outside the ZIP grey.
      const area = (west: string, zip: string, other: string) => ['match', ['get', 'ar'], 'west', west, 'town', zip, 'east', zip, other];
      ensureLayer(m, { id: 'mc-sold-fill', type: 'fill', source: 'mc-sold', paint: {
        'fill-color': dark ? area(...SALE_COLORS.dark) : area(...SALE_COLORS.light),
        'fill-opacity': ['match', ['get', 'ar'], 'other', 0.4, 0.6],
      } });
      ensureLayer(m, { id: 'mc-sold-line', type: 'line', source: 'mc-sold', paint: { 'line-color': dark ? '#fbd3ae' : '#7c2d12', 'line-width': 1, 'line-opacity': ['match', ['get', 'ar'], 'other', 0.4, 1] } });
      applyFilter(m);
    },
  });
  mapRef = map;
  applyFilter(map);
  const maplibregl = map.__maplibregl;
  map.on('click', 'mc-sold-fill', (e: any) => {
    const f = e.features?.[0];
    if (!f) return;
    const row = document.querySelector<HTMLElement>(`tr[data-id="${f.properties.tx}"]`);
    new maplibregl.Popup().setLngLat(e.lngLat).setText(`Parcel ${f.properties.id}`).addTo(map);
    row?.scrollIntoView({ block: 'center' });
  });
}
