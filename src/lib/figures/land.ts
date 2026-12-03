// "Room to build" (issue #71): how land in one area is split by tract size, and how many verified sales of
// each size the county recorded. Pure: takes the area tags, parcel acreage and sales, returns numbers.

type AreaId = 'town' | 'west' | 'east' | 'other';

/** Tract-size bands, in acres: [min, max). */
const SIZE_BANDS: { label: string; min: number; max: number }[] = [
  { label: 'Under 5 acres', min: 0, max: 5 },
  { label: '5 to 10 acres', min: 5, max: 10 },
  { label: '10 to 25 acres', min: 10, max: 25 },
  { label: '25 to 100 acres', min: 25, max: 100 },
  { label: '100 acres or more', min: 100, max: Infinity },
];

interface LandSale { id: string; total_acreage: number | null; year: number | null }

interface LandBand { label: string; min: number; parcels: number; acres: number; share: number; sales: number }

interface LandBySize {
  bands: LandBand[];
  /** Totals for the area. */
  parcels: number; acres: number;
  /** Tracts of `largeMin` acres or more, together. */
  large: { min: number; parcels: number; acres: number; share: number; sales: number };
  /** Tracts of 100 acres or more, together. */
  huge: { min: number; parcels: number; acres: number; share: number };
  /** First and last year with a verified sale in the area. */
  years: [number, number] | null;
}

/**
 * Land in one area by tract size (parcels and mapped acres) beside the verified sales of the same size there.
 * A parcel without mapped acreage is left out; a sale is sized by its total acreage and placed by its area tag.
 */
export function landBySize(opts: {
  area: AreaId;
  tags: { parcels: Record<string, { ar: AreaId }>; sales: Record<string, { ar: AreaId }> };
  acres: Record<string, { a?: number }>;
  sales: LandSale[];
  largeMin?: number;
}): LandBySize | null {
  const { area, tags, acres, sales, largeMin = 25 } = opts;
  const sizes = Object.entries(tags.parcels)
    .filter(([id, t]) => t.ar === area && typeof acres[id]?.a === 'number')
    .map(([id]) => acres[id].a!);
  if (!sizes.length) return null;
  const total = sizes.reduce((s, a) => s + a, 0);
  const sold = sales.filter((t) => tags.sales[t.id]?.ar === area && t.total_acreage !== null);
  const pct = (a: number) => Math.round((a / total) * 100);
  const bands = SIZE_BANDS.map((b) => {
    const inBand = sizes.filter((a) => a >= b.min && a < b.max);
    const acresIn = inBand.reduce((s, a) => s + a, 0);
    return { label: b.label, min: b.min, parcels: inBand.length, acres: Math.round(acresIn), share: pct(acresIn),
      sales: sold.filter((t) => t.total_acreage! >= b.min && t.total_acreage! < b.max).length };
  });
  const big = sizes.filter((a) => a >= largeMin);
  const bigAcres = big.reduce((s, a) => s + a, 0);
  const huge = sizes.filter((a) => a >= 100);
  const hugeAcres = huge.reduce((s, a) => s + a, 0);
  const years = sold.map((t) => t.year).filter((y): y is number => y !== null).sort();
  return {
    bands, parcels: sizes.length, acres: Math.round(total),
    large: { min: largeMin, parcels: big.length, acres: Math.round(bigAcres), share: pct(bigAcres), sales: sold.filter((t) => t.total_acreage! >= largeMin).length },
    huge: { min: 100, parcels: huge.length, acres: Math.round(hugeAcres), share: pct(hugeAcres) },
    years: years.length ? [years[0], years[years.length - 1]] : null,
  };
}
