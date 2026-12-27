// Land for sale on the homepage map: its layer, and each lot as a point.
import type { landForSale } from './lots';

/** The homepage map layer for land for sale (drawn on top of the places, larger, picks ringed in gold). */
export const LAND_LAYER = { id: 'land', label: 'Land for sale, 3 to 20 acres', color: '#1f6b3a', darkColor: '#7fd69a' };

/**
 * Land for sale as points for the homepage map: each lot at its parcel's center (data/published/parcels.json `c`),
 * linked to its checklist and map on the parcel lookup page. A lot split from a bigger parcel, or one of several lots
 * on the same parcel, is marked approximate; lots that share a parcel are spread a little apart so each can be selected.
 * Lots whose parcel has no mapped center are left off.
 */
export function landForSaleGeo(lots: ReturnType<typeof landForSale>['listings'], centers: Record<string, { a?: number; c?: [number, number] }>, mapHref: string) {
  const perParcel = new Map<string, number>();
  for (const l of lots) perParcel.set(l.parcel, (perParcel.get(l.parcel) ?? 0) + 1);
  const seen = new Map<string, number>();
  return lots.flatMap((l) => {
    // An edge-county lot has no parcel: it sits at its parcel's middle when we know it, else at the listing's own pin, marked approximate.
    const p = l.pin ? { c: l.pin, a: undefined } : centers[l.parcel];
    if (!p?.c) return [];
    const k = seen.get(l.parcel) ?? 0;
    seen.set(l.parcel, k + 1);
    const shared = perParcel.get(l.parcel)! > 1;
    // About 250 m apart, around the parcel center, for lots that share one.
    const angle = (2 * Math.PI * k) / perParcel.get(l.parcel)!;
    const at: [number, number] = shared
      ? [+(p.c[0] + 0.0029 * Math.cos(angle)).toFixed(5), +(p.c[1] + 0.00225 * Math.sin(angle)).toFixed(5)]
      : p.c;
    const split = (!!l.pin && !l.onParcel) || shared || (p.a !== undefined && p.a > Number(l.acres.replace(/,/g, '')) * 1.15);
    return [{
      type: 'Feature' as const,
      properties: {
        id: `lot-${l.n}`, name: `${l.pick ? '★ ' : ''}${l.address}`, layer: LAND_LAYER.id, pick: l.pick ?? 'none',
        kind: `For sale: ${l.price}, ${l.acres} acres (${l.perAcre})${l.where ? `, ${l.where}` : ''}`,
        precision: split ? 'approximate' : 'exact', href: `${mapHref}?lot=${l.n}#lot-${l.n}`, external: false,
        linkText: 'Checklist and map', ar: 'west' as const,
      },
      geometry: { type: 'Point' as const, coordinates: at },
    }];
  });
}
