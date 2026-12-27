// The HTML of the parcel page's detail panel: summary, buyer checklist and the "not found" notice. No DOM or map here,
// so tests can check the text; parcel-lookup.ts puts it on the page.
import { fmtDate, usd } from '../lib/figures/format';
import { esc } from './html';

export interface Rec { c: [number, number]; a: number | null; f?: string[]; fs?: number; /** Percent of the parcel with a gentle slope. */ g?: number; /** Percent of the parcel whose soil is very, somewhat and not limited for septic; the rest is not rated. */ s?: [number, number, number] }
interface Sale { date: string | null; price: number | null; n: number; id: string }
export type Hist = Record<string, Sale[]>;
interface Row { check: string; known: string; ok: boolean; confirm: { label: string; url: string } | null; html?: boolean }
export interface Lot { n: number; pin: [number, number] | null; mapped: string | null; onParcel: boolean; where: string | null; address: string; price: string; acres: string; perAcre: string; listed: string | null; url: string; note: string | null; land: string | null; caution: string | null; why: string | null; since: string | null; history: string[]; checklist: Row[] }
export type ForSale = Record<string, Lot[]>;
/** The checklist's caption for a lot for sale and for any other parcel (src/content/captions.yaml). */
export interface Captions { lot: string; parcel: string; /** What counts as a gentle slope, in percent (slope.json). */ gentle: number }
export type Confirm = Record<string, { label: string; url: string }>;

/** One looked-up parcel and what the page knows about it. */
interface Found { id: string; rec: Rec; lot: Lot | null; sales: Sale[] }

/** A buyer checklist as a table: each check, what we know (✓) or still need to ask (?), and who confirms it. */
function checkTable(rows: Row[], caption: string): string {
  return `<table class="lot-check"><caption>${esc(caption)}</caption>
    <thead><tr><th scope="col">Check</th><th scope="col">What we know</th><th scope="col">Confirm with</th></tr></thead>
    <tbody>${rows.map((r) => `<tr class="${r.ok ? 'is-known' : 'is-ask'}"><th scope="row"><span class="lot-check-mark" aria-hidden="true">${r.ok ? '✓' : '?'}</span>${esc(r.check)}</th><td>${r.html ? r.known : esc(r.known)}</td><td>${r.confirm ? `<a href="${esc(r.confirm.url)}" rel="noopener">${esc(r.confirm.label)}</a>` : 'The listing agent'}</td></tr>`).join('')}</tbody></table>`;
}

/** How much of the parcel is gently sloped, from the elevation map. Null for a parcel with no figure. */
function slopeRow(rec: Rec, gentle: number, confirm: Confirm): Row | null {
  if (rec.g === undefined) return null;
  const share = rec.g === 0 ? 'Almost none' : rec.g === 100 ? 'Nearly all' : `About ${rec.g}%`;
  return { check: 'Slope', ok: true, confirm: confirm.topo ?? null,
    known: `${share} of the parcel has a slope under ${gentle}% (USGS elevation map, not a site evaluation)` };
}

/** How the soil survey rates the parcel's soil for a septic drainfield. Null for a parcel with no figure. */
function soilRow(rec: Rec, confirm: Confirm): Row | null {
  if (!rec.s) return null;
  const [very, somewhat, not] = rec.s;
  const parts = [[very, 'very limited'], [somewhat, 'somewhat limited'], [not, 'not limited'], [100 - very - somewhat - not, 'not rated']] as const;
  const note = '(USDA soil map, not a site evaluation)';
  const row = { check: 'Soil for septic', ok: true, confirm: confirm.soilSurvey ?? null };
  if (very + somewhat + not === 0) return { ...row, known: `Not rated: mostly rock land or water ${note}` };
  const shares = parts.filter(([n]) => n > 0).map(([n, label]) => (n === 100 ? `all ${label}` : `${n}% ${label}`));
  return { ...row, known: `Rated ${shares.join(', ')} for a standard drainfield ${note}` };
}

/** The rows with `added` placed right after the flood zone, or last when there is no flood row. */
function afterFlood(rows: Row[], ...added: (Row | null)[]): Row[] {
  const more = added.filter((r) => r !== null);
  const at = rows.findIndex((r) => r.check === 'Flood zone');
  return at < 0 ? [...rows, ...more] : [...rows.slice(0, at + 1), ...more, ...rows.slice(at + 1)];
}

/** Map IDs close to what was typed: same start first, then the same ignoring dashes. */
export function suggest(index: Record<string, Rec>, q: string, n = 8): string[] {
  const keys = Object.keys(index);
  const starts = keys.filter((k) => k.startsWith(q));
  const loose = q.replace(/-/g, '');
  const more = starts.length ? [] : keys.filter((k) => k.replace(/-/g, '').startsWith(loose));
  return [...starts, ...more].slice(0, n);
}

/** The notice for a map ID the parcel layer does not have, with close matches to try. */
export function notFoundHtml(q: string, sug: string[]): string {
  return `<p class="notice">No parcel <strong>${esc(q)}</strong> in the Virginia parcel layer for Madison County.` +
    (sug.length ? ` Did you mean: ${sug.map((s) => `<a href="?q=${encodeURIComponent(s)}">${esc(s)}</a>`).join(', ')}?` : ' Check the map ID in the county GIS.') + '</p>';
}

/** The panel's top: the lot when the parcel is for sale, otherwise what the county map shows. */
export function summaryHtml({ id: q, rec: r, lot, sales }: Found): string {
  const latest = [...sales].sort((x, y) => (x.date ?? '').localeCompare(y.date ?? '')).at(-1);
  const acres = r.a !== null ? `${r.a.toLocaleString('en-US')} mapped acres` : 'Not on the county map';
  return `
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
}

/** The buyer checklist (the lot's own rows, or what the county map shows), past sales and the lot's price history. */
export function checklistHtml({ id: q, rec: r, lot, sales }: Found, confirm: Confirm, salesUrl: string, captions: Captions): string {
  const salesTxt = sales.length
    ? sales.map((x) => `${fmtDate(x.date)}: ${usd(x.price)}${x.n > 1 ? ` (one sale covering ${x.n} parcels)` : ''} · <a href="${salesUrl}?parcel=${encodeURIComponent(q)}">see in sales table</a>`).join('<br>')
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
  return checkTable([...afterFlood(lot?.checklist ?? plain, slopeRow(r, captions.gentle, confirm), soilRow(r, confirm)), ...(lot?.pin ? [] : [salesRow])], lot ? captions.lot : captions.parcel) +
    (lot && lot.history.length > 1 ? `<details class="lot-history"><summary>Price history</summary><ol>${lot.history.map((h) => `<li>${esc(h)}</li>`).join('')}</ol></details>` : '');
}
