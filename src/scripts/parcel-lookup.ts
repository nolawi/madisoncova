import { fmtDate, usd } from '../lib/figures/format';
import { normalizeParcelQuery } from '../lib/figures/sales';
import { createMap, ensureLayer, ensureSource, isDark } from './basemap';

interface Rec { c: [number, number]; a: number | null; f?: string[]; fs?: number }
type Hist = Record<string, { date: string | null; price: number | null; n: number; id: string }[]>;
type ForSale = Record<string, { address: string; price: string; acres: string; url: string }[]>;

const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);

function suggest(index: Record<string, Rec>, q: string, n = 8): string[] {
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
  const forSale: ForSale = JSON.parse(document.getElementById('parcel-forsale')?.textContent || '{}');
  let index: Record<string, Rec> | null = null;
  let map: any = null;

  const loadIndex = async () => (index ??= await (await fetch(`${cfg.base}data/parcel-index.json`)).json());

  let current = '';
  async function showMap(id: string) {
    mapEl!.hidden = false;
    current = id;
    const dark = isDark();
    const select = () => {
      if (!map.getLayer('mc-sel-fill')) return;
      map.setFilter('mc-sel-fill', ['==', ['get', 'id'], current]);
      map.setFilter('mc-sel-line', ['==', ['get', 'id'], current]);
    };
    const fly = () => {
      const r = index![current];
      map.flyTo({ center: r.c, zoom: r.a && r.a > 200 ? 13 : r.a && r.a > 20 ? 14.5 : 16 });
    };
    if (map) { select(); fly(); return; }
    map = await createMap({
      container: mapEl!,
      base: cfg.base,
      bounds: cfg.bbox,
      quiet: true,
      attribution: 'Parcels: VGIN/VDEM · Flood: FEMA NFHL',
      overlays: (m) => {
        ensureSource(m, 'mc-parcels', { type: 'geojson', data: `${cfg.base}data/parcels.geojson` });
        ensureSource(m, 'mc-flood', { type: 'geojson', data: `${cfg.base}data/flood.geojson` });
        ensureLayer(m, { id: 'mc-flood', type: 'fill', source: 'mc-flood', paint: { 'fill-color': '#2b6cb0', 'fill-opacity': 0.35 } });
        ensureLayer(m, { id: 'mc-parcel-line', type: 'line', source: 'mc-parcels', minzoom: 12, paint: { 'line-color': dark ? '#9aa39d' : '#5d6862', 'line-width': 0.6 } });
        ensureLayer(m, { id: 'mc-sel-fill', type: 'fill', source: 'mc-parcels', paint: { 'fill-color': '#c2410c', 'fill-opacity': 0.3 }, filter: ['==', ['get', 'id'], ''] });
        ensureLayer(m, { id: 'mc-sel-line', type: 'line', source: 'mc-parcels', paint: { 'line-color': '#c2410c', 'line-width': 2.5 }, filter: ['==', ['get', 'id'], ''] });
        if (map) select();
      },
    });
    select();
    fly();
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
    const listed = forSale[q] ?? [];
    const floodTxt = r.f
      ? `<span class="badge warn">Map indication: flood zone ${r.f.map(esc).join(', ')}</span> About ${Math.round((r.fs ?? 0) * 100)}% of the mapped outline overlaps a FEMA Special Flood Hazard Area. This is not a flood determination.`
      : 'No FEMA Special Flood Hazard Area overlaps the mapped outline. Areas outside these zones can still flood.';
    out!.innerHTML = `
      <section class="card" aria-labelledby="pr-h">
        <h2 id="pr-h">Parcel ${esc(q)}</h2>
        <dl>
          ${listed.length ? `<dt>For sale now</dt><dd><ul>${listed.map((l) => `<li>${esc(l.address)}: ${esc(l.acres)} acres, ${esc(l.price)} · <a href="${esc(l.url)}" rel="noopener">see the listing</a></li>`).join('')}</ul></dd>` : ''}
          <dt>Mapped acreage</dt><dd>${r.a !== null ? `${r.a.toLocaleString('en-US')} acres (from the map outline; not a survey)` : 'Unknown'}</dd>
          <dt>FEMA flood map</dt><dd>${floodTxt}</dd>
          <dt>Verified sales in county file</dt><dd>${sales.length ? `<ul>${sales.map((s) => `<li>${fmtDate(s.date)}: ${usd(s.price)}${s.n > 1 ? ` (one sale covering ${s.n} parcels)` : ''} · <a href="${cfg.salesUrl}?parcel=${encodeURIComponent(q)}">see in sales table</a></li>`).join('')}</ul>` : 'None in the 2022–2024 verified file (which is a partial subset of sales).'}</dd>
          <dt>Zoning</dt><dd>Not shown here. Check the zoning layer in the county GIS and confirm with the Zoning &amp; Planning office.</dd>
        </dl>
      </section>`;
    await showMap(q);
  }

  // Lots for sale (src/components/LandLots.astro): "Show on the map" opens the map right under that lot's card, and
  // a second press hides it again. The form lookup puts the map back in its usual place under the result.
  const home = document.createComment('parcel-map-home');
  mapEl.before(home);
  const lotButtons = [...document.querySelectorAll<HTMLButtonElement>('button[data-lot-parcel]')];
  const resetLots = () => lotButtons.forEach((b) => {
    b.setAttribute('aria-expanded', 'false');
    b.textContent = 'Show on the map';
    b.closest('li')?.classList.remove('is-open');
  });
  const putMapHome = () => { if (mapEl.previousSibling !== home) home.after(mapEl); };
  async function showLot(btn: HTMLButtonElement) {
    const card = btn.closest('li')!;
    if (btn.getAttribute('aria-expanded') === 'true') {
      resetLots();
      mapEl!.hidden = true;
      putMapHome();
      return;
    }
    resetLots();
    out!.innerHTML = '';
    btn.setAttribute('aria-expanded', 'true');
    btn.textContent = 'Hide the map';
    let slot = card.querySelector<HTMLElement>('.lot-slot');
    if (!slot) { slot = document.createElement('div'); slot.className = 'lot-slot'; card.append(slot); }
    card.classList.add('is-open');
    slot.append(mapEl!);
    await loadIndex();
    await showMap(btn.dataset.lotParcel!);
    // The map may have been drawn at another size before it moved here: fit it to its new box, then centre the lot.
    map?.resize();
    await showMap(btn.dataset.lotParcel!);
    history.replaceState(null, '', `${location.pathname}?lot=${card.id.replace('lot-', '')}#${card.id}`);
  }
  lotButtons.forEach((b) => b.addEventListener('click', () => void showLot(b)));

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    resetLots();
    putMapHome();
    map?.resize();
    void lookup(String(new FormData(form).get('q') || ''), true);
  });
  const lot0 = new URLSearchParams(location.search).get('lot');
  const lotBtn = lot0 ? document.querySelector<HTMLButtonElement>(`#lot-${CSS.escape(lot0)} button[data-lot-parcel]`) : null;
  if (lotBtn) void showLot(lotBtn);
  const q0 = new URLSearchParams(location.search).get('q');
  if (q0) {
    (document.getElementById('parcel-q') as HTMLInputElement).value = q0;
    void lookup(q0, false);
  }
}
