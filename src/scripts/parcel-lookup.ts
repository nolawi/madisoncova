import { fmtDate, normalizeParcelQuery, usd } from '../lib/filters';

interface Rec { c: [number, number]; a: number | null; f?: string[]; fs?: number }
type Hist = Record<string, { date: string | null; price: number | null; n: number; id: string }[]>;

const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);

export function suggest(index: Record<string, Rec>, q: string, n = 8): string[] {
  const keys = Object.keys(index);
  const starts = keys.filter((k) => k.startsWith(q));
  const loose = q.replace(/-/g, '');
  const more = starts.length ? [] : keys.filter((k) => k.replace(/-/g, '').startsWith(loose));
  return [...starts, ...more].slice(0, n);
}

export async function initParcelLookup(): Promise<void> {
  const form = document.getElementById('parcel-form') as HTMLFormElement | null;
  const out = document.getElementById('parcel-result');
  const mapEl = document.getElementById('parcel-map');
  if (!form || !out || !mapEl) return;
  const cfg = JSON.parse(document.getElementById('parcel-cfg')!.textContent || '{}');
  const hist: Hist = JSON.parse(document.getElementById('parcel-sales')!.textContent || '{}');
  let index: Record<string, Rec> | null = null;
  let map: any = null;

  const loadIndex = async () => (index ??= await (await fetch(`${cfg.base}data/parcel-index.json`)).json());

  async function showMap(id: string) {
    mapEl!.hidden = false;
    const maplibregl = (await import('maplibre-gl')).default;
    await import('maplibre-gl/dist/maplibre-gl.css');
    const dark = matchMedia('(prefers-color-scheme: dark)').matches;
    const select = () => {
      map.setFilter('sel-fill', ['==', ['get', 'id'], id]);
      map.setFilter('sel-line', ['==', ['get', 'id'], id]);
      const r = index![id]!;
      map.flyTo({ center: r.c, zoom: r.a && r.a > 200 ? 13 : r.a && r.a > 20 ? 14.5 : 16 });
    };
    if (map) { select(); return; }
    map = new maplibregl.Map({
      container: mapEl!,
      style: { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': dark ? '#1b201d' : '#f3f1ea' } }] },
      bounds: cfg.bbox,
      attributionControl: { compact: true, customAttribution: 'Parcels: VGIN/VDEM · Flood: FEMA NFHL' },
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }));
    map.on('load', () => {
      map.addSource('parcels', { type: 'geojson', data: `${cfg.base}data/parcels.geojson` });
      map.addSource('flood', { type: 'geojson', data: `${cfg.base}data/flood.geojson` });
      map.addLayer({ id: 'flood', type: 'fill', source: 'flood', paint: { 'fill-color': '#2b6cb0', 'fill-opacity': 0.35 } });
      map.addLayer({ id: 'parcel-line', type: 'line', source: 'parcels', paint: { 'line-color': dark ? '#5d6862' : '#9aa39d', 'line-width': 0.5 } });
      map.addLayer({ id: 'sel-fill', type: 'fill', source: 'parcels', paint: { 'fill-color': '#c2410c', 'fill-opacity': 0.3 }, filter: ['==', ['get', 'id'], ''] });
      map.addLayer({ id: 'sel-line', type: 'line', source: 'parcels', paint: { 'line-color': '#c2410c', 'line-width': 2.5 }, filter: ['==', ['get', 'id'], ''] });
      map.on('click', 'parcel-line', () => {});
      select();
    });
  }

  async function lookup(raw: string, push: boolean) {
    const q = normalizeParcelQuery(raw);
    if (!q) return;
    out!.innerHTML = '<p>Looking up…</p>';
    const idx = await loadIndex();
    if (push) history.replaceState(null, '', `${location.pathname}?q=${encodeURIComponent(q)}`);
    const r = idx[q];
    if (!r) {
      const sug = suggest(idx, q);
      out!.innerHTML = `<p class="notice">No parcel <strong>${esc(q)}</strong> in the Virginia parcel layer for Madison County.` +
        (sug.length ? ` Did you mean: ${sug.map((s) => `<a href="?q=${encodeURIComponent(s)}">${esc(s)}</a>`).join(', ')}?` : ' Check the map ID in the county GIS.') + '</p>';
      mapEl!.hidden = true;
      return;
    }
    const sales = hist[q] ?? [];
    const floodTxt = r.f
      ? `<span class="badge warn">Map indication: flood zone ${r.f.map(esc).join(', ')}</span> About ${Math.round((r.fs ?? 0) * 100)}% of the mapped outline overlaps a FEMA Special Flood Hazard Area. This is not a flood determination.`
      : 'No FEMA Special Flood Hazard Area overlaps the mapped outline. Areas outside these zones can still flood.';
    out!.innerHTML = `
      <section class="card" aria-labelledby="pr-h">
        <h2 id="pr-h">Parcel ${esc(q)}</h2>
        <dl>
          <dt>Mapped acreage</dt><dd>${r.a !== null ? `${r.a.toLocaleString('en-US')} acres (from the map outline; not a survey)` : 'Unknown'}</dd>
          <dt>FEMA flood map</dt><dd>${floodTxt}</dd>
          <dt>Verified sales in county file</dt><dd>${sales.length ? `<ul>${sales.map((s) => `<li>${fmtDate(s.date)}: ${usd(s.price)}${s.n > 1 ? ` (one sale covering ${s.n} parcels)` : ''} · <a href="${cfg.salesUrl}?parcel=${encodeURIComponent(q)}">see in sales table</a></li>`).join('')}</ul>` : 'None in the 2022–2024 verified file (which is a partial subset of sales).'}</dd>
          <dt>Zoning</dt><dd>Not shown here. Check the zoning layer in the county GIS and confirm with the Zoning &amp; Planning office.</dd>
        </dl>
      </section>`;
    await showMap(q);
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    lookup(String(new FormData(form).get('q') || ''), true);
  });
  const q0 = new URLSearchParams(location.search).get('q');
  if (q0) {
    (document.getElementById('parcel-q') as HTMLInputElement).value = q0;
    lookup(q0, false);
  }
}
