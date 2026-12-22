// The homepage's "Downtown Madison is changing" section.
import { load } from '../../data';
import type { nearTownPerAcre } from '../../figures/areas';
import { fmtDay, usdRound } from '../../figures/format';
import { DOWNTOWN } from '../../site/downtown';
import { source } from '../../site/sources';

/**
 * "Downtown Madison is changing": the 2026 auction of three downtown parcels from src/content/downtown.yaml, with
 * each parcel's mapped acres and a parcel lookup link, how far the west-of-town communities are from it, the
 * published Madison Market concept, and the price per acre near town by estimated drive time and side (when sales are loaded).
 */
export function downtownBlock(base: string, westMinutes: { name: string; minutes: number }[], acre: ReturnType<typeof nearTownPerAcre> | null = null, span = '') {
  const parcels = load('parcels')?.parcels ?? {};
  const rows = DOWNTOWN.parcels.map((p) => {
    const acres = parcels[p.parcel]?.a;
    return {
      ...p, acres: typeof acres === 'number' ? `${acres.toFixed(1)} acres` : null,
      href: `${base}parcels/?q=${encodeURIComponent(p.parcel)}`, source: source(p.source),
    };
  });
  const near = westMinutes.length ? `${westMinutes[0].minutes} to ${westMinutes[westMinutes.length - 1].minutes} minutes` : null;
  const cell = (c: { median: number | null; n: number }) => ({ value: c.median === null ? null : usdRound(c.median), n: c.n });
  const landRows = acre ? [...acre.bands, ...acre.sides].map((r) => ({ label: r.label, small: cell(r.small), mid: cell(r.mid) })) : [];
  return {
    heading: DOWNTOWN.heading, intro: DOWNTOWN.intro, note: DOWNTOWN.note, checked: fmtDay(DOWNTOWN.checked), rows,
    near: near ? `The communities toward the Blue Ridge are an estimated ${near} from here by car.` : null,
    market: { ...DOWNTOWN.market, source: source(DOWNTOWN.market.source) },
    land: landRows.some((r) => r.small.value || r.mid.value)
      ? { ...DOWNTOWN.land, rows: landRows, bands: acre!.bands.length, minSales: acre!.minSales, span, salesHref: `${base}sales/` }
      : null,
  };
}
