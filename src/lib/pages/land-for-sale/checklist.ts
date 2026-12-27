// The buyer checklist on each lot for sale: what the listing says or the county map shows, and who confirms it.
import type { RegionCounty } from '../../data';
import { usd } from '../../figures/format';
import type { LAND_FOR_SALE } from '../../site/land-for-sale';
import { source } from '../../site/sources';

type Listing = (typeof LAND_FOR_SALE)['listings'][number];

/**
 * The county's mapped acreage for a lot's parcel, beside the listed acreage: the same lot when they agree within 15%,
 * otherwise a lot split from a bigger parcel or one that spans more parcels than the one named.
 */
export function mappedParcel(parcel: string, mapped: number, listed: number): string {
  const a = `${mapped.toLocaleString('en-US', { maximumFractionDigits: 2 })} acres`;
  if (Math.abs(mapped - listed) <= listed * 0.15) return `${a} (parcel ${parcel}, from the map outline)`;
  return mapped > listed
    ? `Parcel ${parcel} maps at ${a}; this lot was split from it`
    : `Parcel ${parcel} maps at ${a}, less than listed: check the survey, or whether the sale takes in more parcels`;
}

/** One line of a lot's buyer checklist: what we know, whether it is settled, and who confirms it. */
export interface CheckRow { check: string; known: string; ok: boolean; confirm: { label: string; url: string } | null }

const floodWords = (zones?: string[], share = 0) => (zones?.length ? `Zone ${zones.join(', ')} on about ${Math.round(share * 100)}% of the parcel (FEMA map)` : 'None on the parcel (FEMA map)');

const NOT_STATED = 'Not stated in the listing';

/** Madison offices that a lot over the county line asks of its own county instead (pipeline/sources.yaml `offices`). */
const EDGE_OFFICE = new Set(['planning', 'clerk', 'building', 'revenue']);

/** What the map says about a lot: its flood zone and its acreage, each settled or not. */
type OnMap = Record<'flood' | 'acreage', { ok: boolean; known: string }>;

/** A Madison lot, from the county's parcel layer (parcels.json). */
const madisonMap = (parcel: string, listed: number, p?: { a?: number; f?: string[]; fs?: number }): OnMap => ({
  flood: { ok: !!p, known: p ? floodWords(p.f, p.fs) : 'Not on the county map' },
  acreage: { ok: !!p?.a, known: p?.a ? mappedParcel(parcel, p.a, listed) : 'Not on the county map' },
});

/**
 * A lot over the county line. `record` holds its parcel's mapped acreage and flood zones when the state parcel layer has
 * that county (Greene); Rappahannock has no free parcel map.
 */
const edgeMap = (edge: RegionCounty, listed: number, record: Listing['record']): OnMap => ({
  flood: { ok: !!record, known: record ? floodWords(record.flood?.zones, record.flood?.share) : 'Not checked here: look the lot up on the FEMA map' },
  acreage: { ok: !!record, known: record ? mappedParcel(record.parcels.join(' and '), record.acres, listed)
    : `No free parcel map for ${edge.name.split(',')[0]}: ask for the survey or plat` },
});

/**
 * A lot's buyer checklist in plain words (the items of src/content/checklist.yaml that apply to land), each marked settled
 * or "ask", with the office that gives the official answer. A lot in an edge county asks its own county offices and
 * health district (sources.yaml `region` offices and health).
 */
export function lotChecklist({ facts: f = {}, acres, record }: Pick<Listing, 'facts' | 'acres' | 'record'>, parcel: string,
  p?: { a?: number; f?: string[]; fs?: number }, edge: RegionCounty | null = null): CheckRow[] {
  const from = (k: string) => {
    const s = source((edge && EDGE_OFFICE.has(k) && edge.offices) || (k === 'vdhDistrict' && edge?.health) || k);
    return { label: s.label ?? s.name, url: s.url };
  };
  const said = (v: string | undefined, check: string, confirm: CheckRow['confirm']): CheckRow =>
    ({ check, known: v ?? NOT_STATED, ok: v !== undefined, confirm });
  const map = edge ? edgeMap(edge, acres, record) : madisonMap(parcel, acres, p);
  return [
    said(f.zoning, 'Zoning', from('planning')),
    said(f.septic, 'Perc test and septic', from('vdhDistrict')),
    said(f.water, 'Well or water', from('vdhDistrict')),
    said(f.power, 'Electric', null),
    said(f.access, 'Road access', from('clerk')),
    { check: 'Flood zone', ok: map.flood.ok, confirm: from('fema'), known: map.flood.known },
    { check: 'Acreage and boundaries', ok: map.acreage.ok, confirm: from('clerk'), known: map.acreage.known },
    { check: 'Building permit', ok: false, confirm: from('building'), known: 'Needed before you build a house, well or septic' },
    { check: 'Conservation easement', ok: false, confirm: from('vofMap'), known: `Not checked: look the ${edge ? 'lot' : 'parcel'} up on the VOF map` },
    { check: 'Taxes', ok: f.taxes !== undefined, confirm: from('revenue'),
      known: f.taxes !== undefined ? `${usd(f.taxes)} a year${f.taxYear ? ` (${f.taxYear})` : ''}; ask about land use taxation` : NOT_STATED },
  ];
}
