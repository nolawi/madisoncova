// The homepage's "Why build here" block: the headline tiles and the communities toward the Blue Ridge.
import { HOME, load, type Dataset } from '../../data';
import { COMPARE } from '../../data/manual';
import { driveFigures, westFigures } from '../../figures/areas';
import { compareCost, costPoints, costTrend, STATE, yearSpan } from '../../figures/build-cost';
import { communityRows } from '../../figures/communities';
import type { compareRows } from '../../figures/compare';
import { fmtN, homeValue, listNames, monthYear, pct, usdRound } from '../../figures/format';
import { growthRank, metroRows, pricePerAcre, taxRows, valueGap } from '../../figures/invest';
import { PERMITS_PAGE } from '../../figures/permits';
import type { Place } from '../../site/places';
import { PITCH } from '../../site/pitch';
import { roomToBuild } from '../land';
import { regionalDrive } from '../regional-drive';
import { BUILD_FROM, type Tile } from './tile';

const county = (rs: { name: string }[]) => listNames(rs.map((r) => r.name.replace(' County', '')));
const ORD = ['', 'fastest', 'second fastest', 'third fastest'];

interface PitchData {
  places: Place[]; base: string; salesSpan: string;
  sales: Dataset<'sales'> | null; areas: Dataset<'areas'> | null;
  drive: ReturnType<typeof driveFigures> | null;
  /** The home county's home value figures and its row beside the neighboring counties. */
  madison: Dataset<'market_county'>['series'][string]['trailing'] | null; rows: ReturnType<typeof compareRows>;
}

export function pitchBlock({ places, base, salesSpan, sales, areas, drive, madison, rows }: PitchData) {
  // "Why build west of Madison" tiles, each shown only when its data is present: the focus area first
  // (ZIP 22727 west of town, from data/published/areas.json), then the county comparisons.
  const tiles: Tile[] = [];
  const west = areas && sales ? westFigures(areas, sales.transactions) : null;
  const minutesOf = new Map(drive?.communities.map((c) => [c.name, c.minutes]) ?? []);
  // Communities west of town, nearest first by estimated drive (or straight-line distance without drive data).
  const order = drive ? drive.communities.map((c) => c.name) : west?.communities ?? [];
  const westCommunities = west ? communityRows(load('communities')?.communities ?? [], places)
    .filter((c) => west.communities.includes(c.name))
    .sort((a, b) => (order.indexOf(a.name) + 1 || 999) - (order.indexOf(b.name) + 1 || 999))
    .map((c) => ({ name: c.name, href: `${base}map/?community=${c.slug}`, minutes: minutesOf.get(c.name) ?? null })) : [];
  if (west) {
    tiles.push({
      figure: `${fmtN(west.acres)} acres`, label: `toward the Blue Ridge in ZIP ${HOME.zip}`,
      detail: `${fmtN(west.parcels)} parcels.${drive?.share != null ? ` ${drive.share}% of the acreage is within an estimated ${drive.within}-minute drive of the town.` : ''}`,
      href: `${base}zip/${HOME.zip}/`, link: `ZIP ${HOME.zip}`,
    });
    // Room to build (#71): large tracts beside how few of them sold, linking to the land section below (#138).
    const room = roomToBuild(base);
    if (room?.large.parcels) {
      const l = room.large;
      tiles.push({
        figure: `${l.share}%`, label: `of that land is in tracts of ${l.min} acres or more`,
        detail: `${fmtN(l.parcels)} tracts hold ${fmtN(l.acres)} acres: room for estates and farms. The county verified only ${l.sales} sale${l.sales === 1 ? '' : 's'} that size there${room.span ? `, ${room.span}` : ''}, a screened subset of deeds.`,
        href: `${base}#land-h`, link: 'Land toward the Blue Ridge',
      });
    } else if (west.big.parcels) {
      tiles.push({
        figure: `${west.big.share}%`, label: `of that land is in tracts of ${west.big.min} acres or more`,
        detail: `${fmtN(west.big.parcels)} parcels hold ${fmtN(west.big.acres)} acres: room for estates and farms. VGIN parcel outlines.`,
        href: `${base}parcels/`, link: 'Look up a parcel',
      });
    }
  }
  const acre = sales ? pricePerAcre(sales.transactions) : [];
  const big = acre.find((b) => b.min === 25), mid = acre.find((b) => b.min === 5);
  // Price per acre rests on few verified sales that include buildings, so it never leads (#154): it goes after the
  // county comparisons, with the sample size and "buildings included" in its label.
  let acreTile: Tile | null = null;
  if (west?.perAcre) {
    const p = west.perAcre;
    acreTile = {
      figure: usdRound(p.west), label: `per acre, 25+ acre tracts toward the Blue Ridge (${p.westN} sales)`,
      detail: `Median price, buildings included. ${p.rest ? `Rest of the county: ${usdRound(p.rest)} (${p.restN} sales). ` : ''}County-verified sales, ${salesSpan}.`,
      href: `${base}sales/`, link: 'Every sale',
    };
  } else if (big?.median) {
    acreTile = {
      figure: usdRound(big.median), label: `median price per acre on tracts of 25+ acres (${big.n} sales)`,
      detail: `Prices include buildings. ${mid?.median ? `5 to 25 acres: ${usdRound(mid.median)} per acre. ` : ''}County-verified sales, ${salesSpan}.`,
      href: `${base}sales/`, link: 'Every sale',
    };
  }
  const cost = costTile(base);
  if (cost) tiles.push(cost);
  const gap = valueGap(rows, HOME.marketKey);
  if (gap) {
    const parts = [gap.higher.length ? `Below ${county(gap.higher)}` : '', gap.lower.length ? `above ${county(gap.lower)}` : ''].filter(Boolean);
    tiles.push({
      figure: homeValue(gap.focus.t.latest_value), label: 'typical home value',
      detail: `${parts.join('; ')}. Zillow, ${monthYear(madison?.latest_month)}.`,
      href: `${base}market/#region-h`, link: 'Compare counties',
    });
  }
  const rank = growthRank(rows, HOME.marketKey);
  if (rank) {
    tiles.push({
      figure: pct(rank.pct), label: 'typical home value over 10 years',
      detail: `The ${ORD[rank.rank] ?? `${rank.rank}th`} rise among Madison and ${rank.of - 1} nearby counties.`,
      href: `${base}market/`, link: 'Housing market',
    });
  }
  const metros = madison?.latest_value ? metroRows(load('market_metro'), madison.latest_value) : [];
  if (metros[0] && metros[0].diff > 0) {
    tiles.push({
      figure: usdRound(metros[0].diff), label: `less than a typical home in the ${metros[0].name}`,
      detail: `${metros.slice(1).map((m) => `${m.name} homes cost ${m.diff >= 0 ? `${usdRound(m.diff)} more` : `${usdRound(-m.diff)} less`}`).join('. ')}. Same Zillow index.`,
      href: `${base}market/#metro-h`, link: 'Metro comparison',
    });
  }
  const taxes = taxRows(COMPARE.tax.rates, rows);
  const myTax = taxes.find((x) => x.k === HOME.marketKey);
  if (myTax) {
    tiles.push({
      figure: `$${myTax.rate.toFixed(2)}`, label: `real estate tax per $100, ${COMPARE.tax.year}`,
      detail: `${myTax.bill ? `About ${usdRound(myTax.bill)} a year on the typical home. ` : ''}Lower than ${county(taxes.filter((x) => x.rate > myTax.rate))}.`,
      href: `${base}market/#tax-h`, link: 'Tax by county',
    });
  }
  if (acreTile) tiles.push(acreTile);
  // Broadband stays on /market/ (#77: the homepage leads with the focus area and keeps eight tiles).
  const regional = regionalDrive();
  const charlottesville = regional?.routes.find((route) => route.name === 'Charlottesville');
  if (regional && charlottesville) {
    tiles.push({
      figure: charlottesville.estimates[0], label: `${regional.from} ${regional.origins[0]} to ${charlottesville.name}`,
      detail: `${regional.method} ${regional.computed} ${regional.built}.`,
      href: `${base}zip/${HOME.zip}/#regional-drive-h`, link: regional.link,
    });
  }

  return { ...PITCH, tiles, westCommunities, driveNote: drive ? 'Estimated drive minutes to the town, from Census road data at typical speeds.' : null };
}

/**
 * The pitch tile for what people spend building here (#97): declared construction cost per new home pooled over the
 * latest three reported years, the latest single year beside it, and the rise from the three years ending 2018. Its
 * sparkline is the yearly cost per home since 2000 with imputed years flagged and outlier years left out.
 */
function costTile(base: string): Tile | null {
  const permits = load('permits');
  const years = permits?.years ?? [];
  const t = costTrend(years, 3, BUILD_FROM);
  if (!t) return null;
  const pts = costPoints(years, 2000);
  const shown = pts.filter((p) => p.v !== null);
  // One figure and one short line (#157): the year-by-year detail, the rise since 2015 and the inflation-adjusted
  // change stay on the permits page, where the tile links.
  const cmp = permits?.compare ? compareCost(permits.compare) : null;
  const va = cmp?.rows.find((r) => r.k === STATE)?.cost ?? null;
  const vsVa = va ? Math.round((t.recent.cost / va - 1) * 100) : null;
  return {
    figure: usdRound(t.recent.cost), label: `to build a new home here, ${yearSpan(t.recent)} average`,
    detail: `${vsVa !== null && vsVa !== 0 ? `${Math.abs(vsVa)}% ${vsVa > 0 ? 'above' : 'below'} the Virginia average. ` : ''}House only, as declared on building permits.`,
    href: `${base}${PERMITS_PAGE}#cost-h`, link: 'Cost per home by year',
    spark: shown.length > 1 ? {
      points: pts,
      label: `Cost per new home by year, from ${usdRound(shown[0].v!)} in ${shown[0].x} to ${usdRound(shown.at(-1)!.v!)} in ${shown.at(-1)!.x}`,
    } : undefined,
  };
}
