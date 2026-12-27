// The parcel page's controls: search box, lot cards, links to a lot, and the detail panel they fill.
// The panel's HTML is in parcel-panel.ts, its map in parcel-map.ts.
import { normalizeParcelQuery } from '../lib/figures/sales';
import { parcelMap } from './parcel-map';
import { checklistHtml, notFoundHtml, suggest, summaryHtml, type Confirm, type ForSale, type Hist, type Lot, type Rec } from './parcel-panel';

export async function initParcelLookup(): Promise<void> {
  const form = document.getElementById('parcel-form') as HTMLFormElement | null;
  const out = document.getElementById('parcel-result');
  const mapEl = document.getElementById('parcel-map');
  const checkEl = document.getElementById('parcel-check');
  if (!form || !out || !mapEl || !checkEl) return;
  const cfg = JSON.parse(document.getElementById('parcel-cfg')!.textContent || '{}');
  const hist: Hist = JSON.parse(document.getElementById('parcel-sales')!.textContent || '{}');
  const forSale: ForSale = JSON.parse(document.getElementById('parcel-forsale')?.textContent || '{}');
  const confirm: Confirm = JSON.parse(document.getElementById('parcel-confirm')?.textContent || '{}');
  let index: Record<string, Rec> | null = null;

  const loadIndex = async () => (index ??= await (await fetch(`${cfg.base}data/parcel-index.json`)).json());
  // Lots placed by the listing's pin (over the county line, no parcel data), keyed like parcels (e.g. RAPPAHANNOCK-8, GREENE-10).
  const pins = Object.entries(forSale).flatMap(([id, lots]) => lots[0]?.pin ? [{ id, at: lots[0].pin }] : []);
  const record = (id: string): (Rec & { outline: boolean }) | null => {
    const r = index?.[id];
    if (r) return { ...r, outline: true };
    const pin = forSale[id]?.[0]?.pin;
    return pin ? { c: pin, a: null, outline: false } : null;
  };

  const map = parcelMap({ el: mapEl, key: document.getElementById('parcel-map-key'), base: cfg.base, bbox: cfg.bbox, pins, find: record });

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
      out!.innerHTML = notFoundHtml(q, suggest(idx, q));
      map.hide();
      markLot(null);
      return;
    }
    const lot = forSale[q]?.[0] ?? null;
    markLot(lot);
    if (url === 'q') history.replaceState(null, '', `${location.pathname}?q=${encodeURIComponent(q)}`);
    if (url === 'lot' && lot) history.replaceState(null, '', `${location.pathname}?lot=${lot.n}`);
    const found = { id: q, rec: r, lot, sales: hist[q] ?? [] };
    out!.innerHTML = summaryHtml(found);
    checkEl!.innerHTML = checklistHtml(found, confirm, cfg.salesUrl, cfg.captions);
    await map.show(q);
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
