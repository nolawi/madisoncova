// "Room to build west of town" (issue #71): land west of the Town of Madison by tract size, beside the county's
// verified sales of each size. Shown on the market page; ready for any other page that wants the block.
import { load } from '../data';
import { fmtN } from '../figures/format';
import { landBySize } from '../figures/land';

export function roomToBuild(base: string) {
  const areas = load('areas');
  const parcels = load('parcels');
  const sales = load('sales');
  if (!areas || !parcels || !sales) return null;
  const land = landBySize({ area: 'west', tags: areas, acres: parcels.parcels, sales: sales.transactions });
  if (!land) return null;
  const west = areas.meta.areas.find((a) => a.id === 'west');
  const span = land.years ? (land.years[0] === land.years[1] ? `${land.years[0]}` : `${land.years[0]} to ${land.years[1]}`) : '';
  const big = land.large;
  return {
    note: west?.note ?? '',
    span,
    /** Tracts of 25 acres or more west of town, for the homepage tile. */
    large: big, zip: areas.meta.zip,
    lead: `West of town in ZIP ${areas.meta.zip}, ${fmtN(big.parcels)} tracts of ${big.min} acres or more hold ${fmtN(big.acres)} acres, ${big.share}% of the land there.`
      + ` The county verified ${big.sales} sale${big.sales === 1 ? '' : 's'} of that size there${span ? ` from ${span}` : ''}.`,
    rows: land.bands.map((b) => ({ label: b.label, parcels: fmtN(b.parcels), acres: fmtN(b.acres), share: `${b.share}%`, sales: String(b.sales) })),
    total: { parcels: fmtN(land.parcels), acres: fmtN(land.acres), sales: String(land.bands.reduce((s, b) => s + b.sales, 0)) },
    salesHref: `${base}sales/`,
    caveat: 'Verified sales are the subset of recorded deeds the county reassessor screened, with uneven coverage before August 2024, '
      + 'so more land changed hands than this shows. No public list of land for sale covers the county. Parcel acreage is mapped from VGIN outlines; '
      + 'a sale is sized by its total acreage and placed by its largest parcel.',
  };
}
