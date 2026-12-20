import { createMap, ensureLayer, ensureSource, isDark } from './basemap';

const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);

interface PlacesMapOptions { mapOptions?: Record<string, unknown> }

export async function initPlacesMap(opts: PlacesMapOptions = {}): Promise<void> {
  const el = document.getElementById('places-map');
  const geoEl = document.getElementById('places-geo');
  if (!el || !geoEl) return;
  const geo = JSON.parse(geoEl.textContent || '{"type":"FeatureCollection","features":[]}');
  const layers: { id: string; color: string; darkColor: string }[] = JSON.parse(document.getElementById('places-layers')?.textContent || '[]');
  const dark = isDark();
  const toggles = [...document.querySelectorAll<HTMLInputElement>('#layer-toggles input[type=checkbox]')];
  // Without toggles (the homepage) every layer shows.
  const visible = () => (toggles.length ? toggles.filter((t) => t.checked).map((t) => t.value) : layers.map((l) => l.id));
  const applyFilter = (m: any) => {
    if (m.getLayer('mc-places')) m.setFilter('mc-places', ['in', ['get', 'layer'], ['literal', visible()]]);
    if (m.getLayer('mc-places-label')) m.setFilter('mc-places-label', ['in', ['get', 'layer'], ['literal', visible()]]);
    // The tinted area toward the Blue Ridge (#102) has its own toggle on /map/; it is always shown elsewhere.
    const west = toggles.length && !visible().includes('west-area') ? 'none' : 'visible';
    if (m.getLayer('mc-west-fill')) m.setLayoutProperty('mc-west-fill', 'visibility', west);
  };
  const color: any[] = ['match', ['get', 'layer']];
  for (const l of layers) color.push(l.id, dark ? l.darkColor : l.color);
  color.push('#555');

  const map = await createMap({
    container: el,
    base: el.dataset.base || '/',
    focus: true,
    mapOptions: opts.mapOptions,
    overlays: (m) => {
      ensureSource(m, 'mc-places', { type: 'geojson', data: geo });
      // ZIP 22727 first (#143): places west of town are drawn larger and on top; places outside the ZIP are faded.
      const west = ['==', ['get', 'ar'], 'west'], outside = ['==', ['get', 'ar'], 'other'];
      // Land for sale (homepage only) is drawn largest and on top; picks get a gold ring.
      const land = ['==', ['get', 'layer'], 'land'], pick = ['all', land, ['!=', ['get', 'pick'], 'none']];
      ensureLayer(m, { id: 'mc-places', type: 'circle', source: 'mc-places', layout: {
        'circle-sort-key': ['case', land, 4, ['match', ['get', 'ar'], 'west', 3, 'town', 2, 'east', 1, 0]],
      }, paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, ['case', land, 8, west, 6.5, 5], 14, ['case', land, 12, west, 10, 8]],
        'circle-color': color,
        'circle-stroke-color': ['case', pick, dark ? '#f2c94c' : '#b7860b', dark ? '#1b201d' : '#ffffff'],
        'circle-stroke-width': ['case', pick, 3, 2],
        // Community-level points are drawn hollow so they do not read as a building location.
        'circle-opacity': ['*', ['case', ['==', ['get', 'precision'], 'community'], 0.35, 1], ['case', outside, 0.4, 1]],
        'circle-stroke-opacity': ['case', outside, 0.4, 1],
      } });
      ensureLayer(m, { id: 'mc-places-label', type: 'symbol', source: 'mc-places', minzoom: 11.5, layout: {
        'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 11, 'text-offset': [0, 1.1], 'text-anchor': 'top', 'text-optional': true,
      }, paint: { 'text-color': dark ? '#e8ebe7' : '#1d2421', 'text-halo-color': dark ? '#1b201d' : '#ffffff', 'text-halo-width': 1.4 } });
      applyFilter(m);
    },
  });
  toggles.forEach((t) => t.addEventListener('change', () => applyFilter(map)));
  const maplibregl = map.__maplibregl;
  const popup = (f: any, at: [number, number]) => {
    const p = f.properties;
    const note = p.precision === 'community' ? '<br><small>Shown at its community, not its exact location</small>' : p.precision === 'approximate' ? '<br><small>Approximate location</small>' : '';
    new maplibregl.Popup({ maxWidth: '260px' }).setLngLat(at)
      .setHTML(`<strong>${esc(p.name)}</strong><br>${esc(p.kind)}${note}<br><a href="${esc(p.href)}"${p.external ? ' rel="noopener"' : ''}>${esc(p.linkText ?? (p.external ? 'Official record' : 'Read more'))}</a>`).addTo(map);
  };
  map.on('click', 'mc-places', (e: any) => { const f = e.features?.[0]; if (f) popup(f, f.geometry.coordinates); });
  map.on('mouseenter', 'mc-places', () => { map.getCanvas().style.cursor = 'pointer'; });
  map.on('mouseleave', 'mc-places', () => { map.getCanvas().style.cursor = ''; });
  // Community links on /map/ (?community=<slug>): move the map there without reloading the page.
  let communityPopup: any = null;
  const showCommunity = (a: HTMLAnchorElement) => {
    const [lon, lat] = (a.dataset.at ?? '').split(',').map(Number);
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) return false;
    map.jumpTo({ center: [lon, lat], zoom: 13 });
    communityPopup?.remove();
    communityPopup = new maplibregl.Popup({ maxWidth: '220px' }).setLngLat([lon, lat]).setHTML(`<strong>${esc(a.dataset.name ?? '')}</strong>`).addTo(map);
    return true;
  };
  document.querySelectorAll<HTMLAnchorElement>('a[data-at]').forEach((a) => a.addEventListener('click', (e) => {
    if (!showCommunity(a)) return;
    e.preventDefault();
    history.replaceState(null, '', a.href);
    el.scrollIntoView({ block: 'center' });
  }));
  const wantCommunity = new URLSearchParams(location.search).get('community');
  const link = wantCommunity && document.querySelector<HTMLAnchorElement>(`#c-${CSS.escape(wantCommunity)} a[data-at]`);
  if (link) showCommunity(link);
  const want = new URLSearchParams(location.search).get('place');
  const f = want && geo.features.find((x: any) => x.properties.id === want);
  if (f) {
    map.jumpTo({ center: f.geometry.coordinates, zoom: 13 });
    popup(f, f.geometry.coordinates);
  }
}
