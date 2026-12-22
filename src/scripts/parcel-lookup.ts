import { fmtDate, usd } from '../lib/figures/format';
import { normalizeParcelQuery } from '../lib/figures/sales';
import { createMap, ensureLayer, ensureSource, isDark } from './basemap';

interface Rec { c: [number, number]; a: number | null; f?: string[]; fs?: number }
type Hist = Record<string, { date: string | null; price: number | null; n: number; id: string }[]>;
interface Row { check: string; known: string; ok: boolean; confirm: { label: string; url: string } | null; html?: boolean }
interface Lot { n: number; pin: [number, number] | null; mapped: string | null; onParcel: boolean; where: string | null; address: string; price: string; acres: string; perAcre: string; listed: string | null; url: string; note: string | null; land: string | null; caution: string | null; why: string | null; since: string | null; history: string[]; checklist: Row[] }
type ForSale = Record<string, Lot[]>;
type Confirm = Record<string, { label: string; url: string }>;

/** A buyer checklist as a table: each check, what we know (✓) or still need to ask (?), and who confirms it. */
function checkTable(rows: Row[], caption: string): string {
  return `<table class="lot-check"><caption>${esc(caption)}</caption>
    <thead><tr><th scope="col">Check</th><th scope="col">What we know</th><th scope="col">Confirm with</th></tr></thead>
    <tbody>${rows.map((r) => `<tr class="${r.ok ? 'is-known' : 'is-ask'}"><th scope="row"><span class="lot-check-mark" aria-hidden="true">${r.ok ? '✓' : '?'}</span>${esc(r.check)}</th><td>${r.html ? r.known : esc(r.known)}</td><td>${r.confirm ? `<a href="${esc(r.confirm.url)}" rel="noopener">${esc(r.confirm.label)}</a>` : 'The listing agent'}</td></tr>`).join('')}</tbody></table>`;
}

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
  const checkEl = document.getElementById('parcel-check');
  const mapKey = document.getElementById('parcel-map-key');
  if (!form || !out || !mapEl || !checkEl) return;
  const cfg = JSON.parse(document.getElementById('parcel-cfg')!.textContent || '{}');
  const hist: Hist = JSON.parse(document.getElementById('parcel-sales')!.textContent || '{}');
  const forSale: ForSale = JSON.parse(document.getElementById('parcel-forsale')?.textContent || '{}');
  const confirm: Confirm = JSON.parse(document.getElementById('parcel-confirm')?.textContent || '{}');
  let index: Record<string, Rec> | null = null;
  let map: any = null;

  const loadIndex = async () => (index ??= await (await fetch(`${cfg.base}data/parcel-index.json`)).json());
  // Lots placed by the listing's pin (over the county line, no parcel data), keyed like parcels (e.g. RAPPAHANNOCK-8, GREENE-10).
  const pins = Object.entries(forSale).flatMap(([id, lots]) => lots[0]?.pin ? [{ type: 'Feature', properties: { id }, geometry: { type: 'Point', coordinates: lots[0].pin } }] : []);
  const record = (id: string): (Rec & { outline: boolean }) | null => {
    const r = index?.[id];
    if (r) return { ...r, outline: true };
    const pin = forSale[id]?.[0]?.pin;
    return pin ? { c: pin, a: null, outline: false } : null;
  };

  let current = '';
  async function showMap(id: string) {
    mapEl!.hidden = false;
    if (mapKey) mapKey.hidden = false;
    current = id;
    const dark = isDark();
    const select = () => {
      if (!map.getLayer('mc-sel-fill')) return;
      map.setFilter('mc-sel-fill', ['==', ['get', 'id'], current]);
      map.setFilter('mc-sel-line', ['==', ['get', 'id'], current]);
      map.setFilter('mc-pin', ['==', ['get', 'id'], current]);
    };
    const fly = () => {
      const r = record(current)!;
      // A pin lot (no parcel outline) opens a little wider, since the pin may be only the listing's rough location.
      map.flyTo({ center: r.c, zoom: !r.outline ? 14 : r.a && r.a > 200 ? 13 : r.a && r.a > 20 ? 14.5 : 16 });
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
        ensureLayer(m, { id: 'mc-sel-line', type: 'line', source: 'mc-parcels', paint: { 'line-color': '#c2410c', 'line-width': 4 }, filter: ['==', ['get', 'id'], ''] });
        // Lots over the county line (#235) have no parcel outline: an orange dot at the parcel's middle or the listing's map pin.
        ensureSource(m, 'mc-pins', { type: 'geojson', data: { type: 'FeatureCollection', features: pins } });
        ensureLayer(m, { id: 'mc-pin', type: 'circle', source: 'mc-pins', paint: { 'circle-radius': 9, 'circle-color': '#c2410c', 'circle-opacity': 0.85, 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2 }, filter: ['==', ['get', 'id'], ''] });
        if (map) select();
      },
    });
    select();
    fly();
  }

  /** The lot cards' "Open" buttons: the one showing in the detail panel is pressed. */
  const lotButtons = [...document.querySelectorAll<HTMLButtonElement>('button[data-lot-parcel]')];
  const showing = document.getElementById('parcel-showing');
  const markLot = (lot: Lot | null) => {
    lotButtons.forEach((b) => {
      const on = b.dataset.lotN === String(lot?.n);
      b.setAttribute('aria-pressed', String(on));
      if (b.firstChild) b.firstChild.textContent = on ? 'Showing' : 'Open';
      b.closest('li')?.classList.toggle('is-open', on);
    });
    // The panel wears the same color as the open card, with the lot's name on top.
    document.getElementById('parcel-detail')?.classList.toggle('has-lot', !!lot);
    if (showing) {
      showing.hidden = !lot;
      showing.textContent = lot ? `Selected lot: ${lot.address} · ${lot.price}` : '';
    }
  };

  /** Show a parcel in the detail panel: summary (and the lot, when it is for sale), map, then the buyer checklist. */
  async function lookup(raw: string, url: 'q' | 'lot' | null) {
    const q = normalizeParcelQuery(raw);
    if (!q) return;
    out!.innerHTML = '<p>Looking up…</p>';
    checkEl!.innerHTML = '';
    const idx = await loadIndex();
    const r = record(q);
    if (!r) {
      if (url === 'q') history.replaceState(null, '', `${location.pathname}?q=${encodeURIComponent(q)}`);
      const sug = suggest(idx, q);
      out!.innerHTML = `<p class="notice">No parcel <strong>${esc(q)}</strong> in the Virginia parcel layer for Madison County.` +
        (sug.length ? ` Did you mean: ${sug.map((s) => `<a href="?q=${encodeURIComponent(s)}">${esc(s)}</a>`).join(', ')}?` : ' Check the map ID in the county GIS.') + '</p>';
      mapEl!.hidden = true;
      if (mapKey) mapKey.hidden = true;
      markLot(null);
      return;
    }
    const sales = hist[q] ?? [];
    const lot = forSale[q]?.[0] ?? null;
    markLot(lot);
    if (url === 'q') history.replaceState(null, '', `${location.pathname}?q=${encodeURIComponent(q)}`);
    if (url === 'lot' && lot) history.replaceState(null, '', `${location.pathname}?lot=${lot.n}`);
    const salesTxt = sales.length
      ? sales.map((x) => `${fmtDate(x.date)}: ${usd(x.price)}${x.n > 1 ? ` (one sale covering ${x.n} parcels)` : ''} · <a href="${cfg.salesUrl}?parcel=${encodeURIComponent(q)}">see in sales table</a>`).join('<br>')
      : 'None in the county’s 2022 to 2024 verified file (which leaves out many sales)';
    const salesRow: Row = { check: 'Past sales', known: salesTxt, ok: sales.length > 0, confirm: confirm.clerk ?? null, html: true };
    const ask = (check: string, key: string, known = 'Ask: not in the open county data'): Row => ({ check, known, ok: false, confirm: confirm[key] ?? null });
    const plain: Row[] = [
      ask('Zoning', 'planning'),
      ask('Perc test and septic', 'vdhDistrict'),
      ask('Well or water', 'vdhDistrict'),
      ask('Road access', 'clerk', 'Ask: check the deed for legal access'),
      { check: 'Flood zone', ok: true, confirm: confirm.fema ?? null,
        known: r.f ? `Zone ${r.f.join(', ')} on about ${Math.round((r.fs ?? 0) * 100)}% of the parcel (FEMA map, not a flood determination)` : 'None on the parcel (FEMA map). Land outside these zones can still flood.' },
      { check: 'Acreage and boundaries', ok: r.a !== null, confirm: confirm.clerk ?? null,
        known: r.a !== null ? `${r.a.toLocaleString('en-US')} acres from the map outline (not a survey)` : 'Not on the county map' },
      ask('Building permit', 'building', 'Needed before you build a house, well or septic'),
      ask('Conservation easement', 'vofMap', 'Not checked: look the parcel up on the VOF map'),
      ask('Taxes', 'revenue', 'Ask the Commissioner of the Revenue, and about land use taxation'),
    ];
    const latest = [...sales].sort((x, y) => (x.date ?? '').localeCompare(y.date ?? '')).at(-1);
    const acres = r.a !== null ? `${r.a.toLocaleString('en-US')} mapped acres` : 'Not on the county map';
    out!.innerHTML = `
      <div class="parcel-summary">
        <h2 id="pr-h">${lot ? esc(lot.address) : `Parcel ${esc(q)}`}</h2>
        ${lot ? `
          ${lot.why ? `<p class="lot-why"><span aria-hidden="true">★ </span>${esc(lot.why)}</p>` : ''}
          <p class="lot-figures"><span class="lot-price">${esc(lot.price)}</span> <span class="lot-acres">${esc(lot.acres)} acres</span></p>
          <p class="lot-meta">${lot.pin ? `${esc(lot.where ?? '')} · ${lot.mapped ? `${lot.onParcel ? 'parcel' : 'part of parcel'} ${esc(lot.mapped)}` : 'map pin from the listing'}` : `Parcel ${esc(q)}`} · ${lot.why ? 'a pick' : 'on the watch list'} · ${esc(lot.perAcre)}${lot.listed ? ` · ${esc(lot.listed)}` : ''}</p>
          ${lot.note ? `<p>${esc(lot.note)}</p>` : ''}
          ${lot.land ? `<p class="lot-land">${esc(lot.land)}</p>` : ''}
          ${lot.since ? `<p class="lot-since">${esc(lot.since)}</p>` : ''}
          ${lot.caution ? `<p class="lot-caution">${esc(lot.caution)}</p>` : ''}
          <p class="lot-actions"><a class="button" href="${esc(lot.url)}" rel="noopener">See the listing</a></p>`
        : `<p class="lot-meta">${acres} · ${r.f ? `FEMA flood zone ${esc(r.f.join(', '))} on part of it` : 'no FEMA flood zone on it'} · ${latest ? `last verified sale ${usd(latest.price)}, ${fmtDate(latest.date)}` : 'no verified sale on file'}</p>`}
      </div>`;
    checkEl!.innerHTML = checkTable([...(lot?.checklist ?? plain), ...(lot?.pin ? [] : [salesRow])], lot ? 'Buyer checklist: what the listing and county map show' : 'Buyer checklist: what the county map shows') +
      (lot && lot.history.length > 1 ? `<details class="lot-history"><summary>Price history</summary><ol>${lot.history.map((h) => `<li>${esc(h)}</li>`).join('')}</ol></details>` : '');
    await showMap(q);
  }

  // After a press: move focus to the panel's heading. Beside the list (wide screens) the panel is already in view;
  // under it (phones) bring it up, and offer a way back to the card.
  const panel = document.getElementById('parcel-detail')!;
  const back = document.getElementById('parcel-back') as HTMLAnchorElement | null;
  const stacked = () => panel.getBoundingClientRect().top > window.innerHeight * 0.5 || panel.getBoundingClientRect().bottom < 0;
  async function openFromList(b: HTMLButtonElement) {
    const card = b.closest('li');
    const toPanel = stacked();
    (document.getElementById('parcel-q') as HTMLInputElement).value = b.dataset.lotParcel!;
    if (back && card) { back.href = `#${card.id}`; back.hidden = !toPanel; }
    await lookup(b.dataset.lotParcel!, 'lot');
    const h = document.getElementById('pr-h');
    if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
    if (toPanel) panel.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  }
  lotButtons.forEach((b) => b.addEventListener('click', () => void openFromList(b)));
  back?.addEventListener('click', (e) => {
    const card = document.querySelector<HTMLElement>(back.getAttribute('href')!);
    if (!card) return;
    e.preventDefault();
    card.scrollIntoView({ block: 'center' });
    card.querySelector<HTMLButtonElement>('button[data-lot-parcel]')?.focus({ preventScroll: true });
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (back) back.hidden = true;
    void lookup(String(new FormData(form).get('q') || ''), 'q');
  });
  const params = new URLSearchParams(location.search);
  const lot0 = params.get('lot');
  const lotBtn = lot0 ? lotButtons.find((b) => b.dataset.lotN === lot0) : null;
  // Nothing asked for: open the first lot (the top pick), so the panel is never empty.
  const q0 = lotBtn?.dataset.lotParcel ?? params.get('q');
  if (q0) (document.getElementById('parcel-q') as HTMLInputElement).value = q0;
  const first = q0 ?? lotButtons[0]?.dataset.lotParcel;
  if (first) void lookup(first, null);
  // A link to one lot (?lot=2): beside the panel, bring its card into view too, so both sides of the pair show.
  if (lotBtn && matchMedia('(min-width: 60rem)').matches) lotBtn.closest('li')?.scrollIntoView({ block: 'nearest' });
}
