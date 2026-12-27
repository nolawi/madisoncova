// The land for sale and parcel lookup page. The lookup script (src/scripts/parcel-lookup.ts) reads the by-parcel records.
import { load } from '../data';
import { captionFor } from '../site/captions';
import { source } from '../site/sources';
import { landForSaleList } from './land-for-sale/lots';
import { landForSaleSchema } from './land-for-sale/schema';

/** Who confirms each item of a parcel's checklist, for parcels with no listing. */
const CONFIRM = ['planning', 'vdhDistrict', 'clerk', 'fema', 'topo', 'soilSurvey', 'building', 'vofMap', 'revenue'];

export function parcelsData(base: string, url: string) {
  const parcels = load('parcels');
  const slope = load('slope');
  // Sale history keyed by parcel, embedded so lookups work offline.
  const history: Record<string, { date: string | null; price: number | null; n: number; id: string }[]> = {};
  for (const t of load('sales')?.transactions ?? []) for (const p of t.parcels) (history[p.map_id] ??= []).push({ date: t.date, price: t.price, n: t.parcel_count, id: t.id });
  // Land for sale, 3 to 20 acres, toward the Blue Ridge (src/content/land-for-sale.yaml), keyed by parcel for the lookup.
  const forSale = landForSaleList(base);
  const lot = (l: NonNullable<typeof forSale>['listings'][number]) => ({
    n: l.n, pin: l.pin, mapped: l.mapped, onParcel: l.onParcel, where: l.where, address: l.address, price: l.price, acres: l.acres, perAcre: l.perAcre, listed: l.listed,
    url: l.url, note: l.note, land: l.land, caution: l.caution, why: l.why, since: l.since, history: l.history, checklist: l.checklist,
  });
  const forSaleByParcel: Record<string, ReturnType<typeof lot>[]> = {};
  for (const l of forSale?.listings ?? []) (forSaleByParcel[l.parcel] ??= []).push(lot(l));
  return {
    captions: { lot: captionFor('checklist-lot'), parcel: captionFor('checklist-parcel'), gentle: slope?.meta.gentle_under ?? 15 },
    parcels, flood: load('flood'), slope, soils: load('soils'), history, forSale, forSaleByParcel,
    forSaleLd: forSale && landForSaleSchema(forSale, url, parcels?.parcels),
    confirm: Object.fromEntries(CONFIRM.map((k) => { const s = source(k); return [k, { label: s.label ?? s.name, url: s.url }]; })),
  };
}
