// "Room to build west of town" (issue #71): land west of the Town of Madison by tract size, beside the county's
// verified sales of each size. Shown on the homepage (#138).
import { load } from '../data';
import { COMPARE } from '../data/manual';
import { fmtDay, fmtN, usd } from '../figures/format';
import { homeTax } from '../figures/invest';
import { landBySize } from '../figures/land';
import { LAND } from '../site/land';
import { source } from '../site/sources';
import { landForSaleList } from './land-for-sale';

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
    lead: `Toward the Blue Ridge in ZIP ${areas.meta.zip}, ${fmtN(big.parcels)} tracts of ${big.min} acres or more hold ${fmtN(big.acres)} acres, ${big.share}% of the land there.`
      + ` The county verified ${big.sales} sale${big.sales === 1 ? '' : 's'} of that size there${span ? ` from ${span}` : ''}.`,
    rows: land.bands.map((b) => ({ label: b.label, parcels: fmtN(b.parcels), acres: fmtN(b.acres), share: `${b.share}%`, sales: String(b.sales) })),
    total: { parcels: fmtN(land.parcels), acres: fmtN(land.acres), sales: String(land.bands.reduce((s, b) => s + b.sales, 0)) },
    salesHref: `${base}sales/`,
  };
}

/** How land is taxed (#145): this year's rate on an example lot, and the land use program. Also on the market page. */
export function landTaxes() {
  const t = homeTax(COMPARE.home_tax);
  return {
    heading: LAND.taxes.heading, text: LAND.taxes.text, source: source(LAND.taxes.source), checked: fmtDay(LAND.taxes.checked),
    example: `At the ${t.now.year} rate of $${t.now.rate.toFixed(2)} per $100, a lot assessed at ${usd(t.example)} is billed ${usd(t.bill)} a year.`,
  };
}

/**
 * The homepage "Land west of town" section (issue #138): the lots for sale, the tract-size table and the
 * sources, with the words from src/content/land.yaml. The headline figures are in the pitch above it (home/pitch.ts).
 * Null when the area data is missing. Throws on an unknown source key.
 */
export function landBlock(base: string) {
  const room = roomToBuild(base);
  if (!room) return null;
  return {
    heading: LAND.heading, intro: LAND.intro, table: LAND.table, caveat: LAND.caveat, checked: fmtDay(LAND.checked),
    lead: room.lead, note: room.note, span: room.span, rows: room.rows, total: room.total, salesHref: room.salesHref,
    official: LAND.sources.map((k) => source(k)),
    forSale: landForSaleList(base)!,
    taxes: landTaxes(),
  };
}
