import { z } from 'astro/zod';
import { readYaml } from '../data/files';
import { landSaleHighlights } from '../figures/land-sales';
import { pricePerAcre as salePricePerAcre } from '../figures/sales';
// Everything the homepage shows, computed in one place so the page only renders and tests can check every figure.
import { load } from '../data';
import { COMPARE } from '../data/manual';
import { compareRows, EXCLUDED_FROM_COMPARE } from '../figures/compare';
import { communityRows, mainCommunities } from '../figures/communities';
import { fmtDate, fmtDay, fmtN, homeValue, listNames, monthYear, pct, usd, usdRound } from '../figures/format';
import { compareCost, costPoints, costTrend, newerShare, paceWords, permitSummary, recentPace, yearSpan } from '../figures/build';
import type { Point } from '../figures/charts';
import { chartWords } from '../site/charts';
import { STATUS_LABEL } from '../figures/growth';
import { featuredPlaces, growthTracker, hubFacts, lastAgenda, latestSale, olderThanMonths } from '../figures/hub';
import { driveFigures, nearTownPerAcre, westFigures } from '../figures/areas';
import { growthRank, metroRows, pricePerAcre, taxRows, valueGap } from '../figures/invest';
import { totals } from '../figures/sales';
import { mapFocus, parkKey, tagPoints } from './maps';
import type { Fact } from '../site/facts';
import { BUILD } from '../site/build';
import { ALLOWS } from '../site/allows';
import { DOWNTOWN } from '../site/downtown';
import { PITCH } from '../site/pitch';
import { LAYERS, placeHref, placePath, placesGeo, slugOf, TYPE_LABEL, type Place } from '../site/places';
import { source } from '../site/sources';
import { HOME_SERVICES } from '../site/home-services';
import { SCHOOL_ENROLLMENT, WIRED_BROADBAND } from '../figures/home-services';
import { HUB_SECTIONS, PUBLISHER_URL } from '../site/seo';
import { regionalDrive } from './regional-drive';
import { LAND_LAYER, landBlock, landForSaleGeo, roomToBuild } from './land';
import { topSaleCards } from './sales';

/** The county's FIPS key in the market data. */
const FOCUS = '51-113';

/** One "Why Madison County" tile: a headline figure, what it measures, the detail behind it and a link. */
interface Tile { figure: string; label: string; detail: string; href: string; link: string; spark?: { points: Point[]; label: string } }
/** One line of the "Latest" strip: a kicker, a linked lead and the rest of the sentence. */
interface Latest { kicker: string; href: string; link: string; rest: string }

/** First year of the "What gets built here" permit figures. */
const BUILD_FROM = 2018;

const county = (rs: { name: string }[]) => listNames(rs.map((r) => r.name.replace(' County', '')));
const ORD = ['', 'fastest', 'second fastest', 'third fastest'];
const sentence = (s: string) => s.replace(/\.$/, '');

export function homeData(opts: { places: Place[]; facts: Fact[]; base: string; origin: string; today: string }) {
  const { places, base, origin, today } = opts;
  const sales = load('sales');
  const market = load('market_county');
  const madison = market?.series[FOCUS]?.trailing ?? null;
  const rows = compareRows(market, EXCLUDED_FROM_COMPARE);
  const salesSpan = sales ? `${fmtDate(sales.meta.data_from)} to ${fmtDate(sales.meta.data_through)}` : '';

  // "Why build west of Madison" tiles, each shown only when its data is present: the focus area first
  // (ZIP 22727 west of town, from data/published/areas.json), then the county comparisons.
  const tiles: Tile[] = [];
  const areas = load('areas');
  const west = areas && sales ? westFigures(areas, sales.transactions) : null;
  const driveData = load('drive');
  const drive = driveData && areas ? driveFigures(driveData, areas) : null;
  const minutesOf = new Map(drive?.communities.map((c) => [c.name, c.minutes]) ?? []);
  // Communities west of town, nearest first by estimated drive (or straight-line distance without drive data).
  const order = drive ? drive.communities.map((c) => c.name) : west?.communities ?? [];
  const westCommunities = west ? communityRows(load('communities')?.communities ?? [], places)
    .filter((c) => west.communities.includes(c.name))
    .sort((a, b) => (order.indexOf(a.name) + 1 || 999) - (order.indexOf(b.name) + 1 || 999))
    .map((c) => ({ name: c.name, href: `${base}map/?community=${c.slug}`, minutes: minutesOf.get(c.name) ?? null })) : [];
  if (west) {
    tiles.push({
      figure: `${fmtN(west.acres)} acres`, label: 'toward the Blue Ridge in ZIP 22727',
      detail: `${fmtN(west.parcels)} parcels.${drive?.share != null ? ` ${drive.share}% of the acreage is within an estimated ${drive.within}-minute drive of the town.` : ''}`,
      href: `${base}zip/22727/`, link: 'ZIP 22727',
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
  const gap = valueGap(rows, FOCUS);
  if (gap) {
    const parts = [gap.higher.length ? `Below ${county(gap.higher)}` : '', gap.lower.length ? `above ${county(gap.lower)}` : ''].filter(Boolean);
    tiles.push({
      figure: homeValue(gap.focus.t.latest_value), label: 'typical home value',
      detail: `${parts.join('; ')}. Zillow, ${monthYear(madison?.latest_month)}.`,
      href: `${base}market/#region-h`, link: 'Compare counties',
    });
  }
  const rank = growthRank(rows, FOCUS);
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
  const myTax = taxes.find((x) => x.k === FOCUS);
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
      href: `${base}zip/22727/#regional-drive-h`, link: regional.link,
    });
  }

  // "Latest in Madison County": the next or latest county step, the latest sale and the latest home value.
  const tracker = growthTracker(places, today);
  const last = sales ? latestSale(sales.transactions) : null;
  const latest: Latest[] = [];
  if (tracker[0]) {
    latest.push({ kicker: tracker[0].upcoming ? 'Coming up' : 'Latest county record', href: `${base}${placePath(tracker[0].place)}`,
      link: tracker[0].place.name, rest: `: ${fmtDay(tracker[0].date)}, ${sentence(tracker[0].event)}.` });
  }
  if (madison) {
    latest.push({ kicker: 'Typical home value', href: `${base}market/`, link: homeValue(madison.latest_value),
      rest: ` in ${monthYear(madison.latest_month)}, ${pct(madison.change_1y?.pct)} over the past year.` });
  }
  // The county's verified sale list can be years old (#153): then the sale goes after the current home value,
  // is labeled as the latest county-verified sale and says why nothing newer is shown.
  if (last) {
    const stale = olderThanMonths(last.date!, today);
    const sale = { kicker: stale ? 'Latest county-verified sale' : 'Latest recorded sale', href: `${base}sales/`, link: usd(last.price),
      rest: ` for ${last.total_acreage ? `${Math.round(last.total_acreage * 10) / 10} acres` : 'a property'}, recorded ${fmtDate(last.date)}.`
        + (stale ? ' It is the newest sale on the county\'s published verified-sales list; the county has not posted a newer list.' : '') };
    if (stale) latest.push(sale);
    else latest.splice(tracker[0] ? 1 : 0, 0, sale);
  }
  const agenda = lastAgenda(load('agenda_watch'));

  // Live figures first, then the first written facts from src/content/facts.yaml (all of them are on /history/).
  const comm = load('communities')?.communities ?? [];
  const facts = [
    ...hubFacts({ decennial: load('decennial'), permits: load('permits'), communities: comm.length, census: { url: source('quickfacts').url, label: 'Census QuickFacts' } }),
    ...opts.facts.slice(0, 3).map((f) => ({ text: f.text, href: f.href ?? 'history/#facts-h', link: f.link ?? 'More facts' })),
  ];

  // Map block: layer counts for the legend, the mini map's points and the better-known communities.
  // The mini map shows ZIP 22727 only (#143): places inside it, west of town first and drawn larger by the script.
  const focus = mapFocus();
  const AREA_RANK: Record<string, number> = { west: 0, town: 1, east: 2, other: 3 };
  const tagged = tagPoints(focus, placesGeo(places, base).features)
    .filter((f) => !focus || f.properties.ar !== 'other')
    .sort((a, b) => AREA_RANK[a.properties.ar] - AREA_RANK[b.properties.ar]);
  // Land for sale (src/content/land-for-sale.yaml) on top: every lot is toward the Blue Ridge or just past the ZIP line.
  const land = landBlock(base);
  const lots = land && land.forSale.listings.length ? landForSaleGeo(land.forSale.listings, load('parcels')?.parcels ?? {}, land.forSale.mapHref) : [];
  const mapLayers = lots.length ? [LAND_LAYER, ...LAYERS] : LAYERS;
  const geo = { type: 'FeatureCollection' as const, features: [...tagged, ...lots] };
  // Lots over the county line (#235) widen the opening view, so visitors see them without panning.
  const edgePlaces = [...new Set((land?.forSale.listings ?? []).flatMap((l) => (l.pin && l.place ? [l.place] : [])))];
  const communities = communityRows(comm, places);
  const commArea = (name: string) => areas?.communities[name]?.ar ?? 'other';
  const map = {
    geo, layers: mapLayers, park: parkKey(),
    legend: mapLayers.map((l) => ({ ...l, n: geo.features.filter((f) => f.properties.layer === l.id).length })).filter((l) => l.n),
    communities: mainCommunities(communities).filter((c) => !focus || commArea(c.name) !== 'other')
      .sort((a, b) => AREA_RANK[commArea(a.name)] - AREA_RANK[commArea(b.name)])
      .map((c) => ({ name: c.name, href: `${base}map/?community=${c.slug}` })),
    communityCount: communities.length,
    focus: focus ? {
      bounds: lotView(focus.bounds, lots).join(','), west: focus.west,
      legend: `${edgePlaces.length ? `Opens on ZIP ${focus.zip} and the land for sale near ${listNames(edgePlaces)}, over the county line. ` : ''}${focus.legend} Only places inside ZIP ${focus.zip} are shown here; places ${focus.names.west.charAt(0).toLowerCase()}${focus.names.west.slice(1)} are drawn larger.${lots.length ? ' Land for sale is drawn largest, and our picks have a gold ring.' : ''}`,
    } : null,
  };

  const t = sales ? totals(sales.transactions) : null;
  const sold = t ? { count: t.count, median: usd(t.median), span: salesSpan } : null;

  const valueRank = rows.findIndex((r) => r.k === FOCUS) + 1;
  const top10y = !!madison && rows.every((r) => r.k === FOCUS || (r.t.change_10y?.pct ?? -Infinity) < (madison.change_10y?.pct ?? -Infinity));
  const marketBlock = {
    data: market,
    tenYear: madison ? pct(madison.change_10y?.pct) : null,
    rank: rows.length > 1 && valueRank > 0
      ? `Compared with ${rows.length - 1} nearby counties: rank ${valueRank} of ${rows.length} by typical value${top10y ? ', with the biggest 10-year rise among them' : ''}.`
      : null,
  };

  const cases = places.filter((p) => p.type === 'development');
  const growth = {
    cases: cases.length,
    live: cases.filter((p) => ['proposed', 'under-review'].includes(p.development!.status)).length,
    tracker: tracker.map((r) => ({
      name: r.place.name, href: `${base}${placePath(r.place)}`, status: r.place.development!.status,
      statusLabel: STATUS_LABEL[r.place.development!.status], when: r.upcoming ? 'Next' : 'Latest', text: `${fmtDay(r.date)}, ${sentence(r.event)}`,
    })),
  };

  const historic = {
    register: places.filter((p) => p.register?.dhr_id).length,
    featured: featuredPlaces(places).map((p) => ({ name: p.name, href: placeHref(p, base), kind: `${TYPE_LABEL[p.type]}${p.era ? `, ${p.era}` : ''}` })),
  };

  const hubList = {
    '@type': 'ItemList', '@id': origin + '#sections', name: 'Sections of the Madison County, Virginia guide',
    itemListElement: HUB_SECTIONS.map(([p, name], i) => ({ '@type': 'ListItem', position: i + 1, name, url: origin + p })),
  };

  const services = {
    broadband: {
      ...HOME_SERVICES.broadband,
      figure: `${WIRED_BROADBAND.share.toFixed(1)}%`,
      asOf: fmtDay(WIRED_BROADBAND.asOf),
      revision: fmtDay(WIRED_BROADBAND.revision),
      source: source('fccWiredCoverage'),
      map: source('fccBroadbandMap'),
    },
    schools: {
      ...HOME_SERVICES.schools,
      figure: fmtN(SCHOOL_ENROLLMENT),
      asOf: fmtDay(HOME_SERVICES.checked),
      source: source('schoolQuality'),
    },
    asOfLabel: HOME_SERVICES.asOf,
    revisedLabel: HOME_SERVICES.revised,
  };

  const landSales = sales?.transactions.some((sale) => sale.land_use === 'vacant')
    ? homeLandSales(base, sales, areas?.sales, salesSpan)
    : null;
  return { services, landSales, land, pitch: { ...PITCH, tiles, westCommunities, driveNote: drive ? 'Estimated drive minutes to the town, from Census road data at typical speeds.' : null }, build: buildBlock(places, base), allows: allowsBlock(), downtown: downtownBlock(base, drive?.communities ?? [], areas && sales && driveData ? nearTownPerAcre(areas, sales.transactions, driveData) : null, salesSpan), topSales: topSaleCards(base, 3), latest, agenda: agenda ? fmtDay(agenda) : null, facts, map, sold, market: marketBlock, growth, historic, hubList };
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
  // change stay on /history/construction/, where the tile links.
  const cmp = permits?.compare ? compareCost(permits.compare, '51') : null;
  const va = cmp?.rows.find((r) => r.k === '51')?.cost ?? null;
  const vsVa = va ? Math.round((t.recent.cost / va - 1) * 100) : null;
  return {
    figure: usdRound(t.recent.cost), label: `to build a new home here, ${yearSpan(t.recent)} average`,
    detail: `${vsVa !== null && vsVa !== 0 ? `${Math.abs(vsVa)}% ${vsVa > 0 ? 'above' : 'below'} the Virginia average. ` : ''}House only, as declared on building permits.`,
    href: `${base}history/construction/#cost-h`, link: 'Cost per home by year',
    spark: shown.length > 1 ? {
      points: pts,
      label: `Cost per new home by year, from ${usdRound(shown[0].v!)} in ${shown[0].x} to ${usdRound(shown.at(-1)!.v!)} in ${shown.at(-1)!.x}`,
    } : undefined,
  };
}

/**
 * "What gets built here": new homes permitted per year and their construction cost (Census permits), plus the
 * example estates from src/content/build.yaml, each linking to Zillow. Throws on an unknown place id.
 */
export function buildBlock(places: Place[], base: string) {
  const years = load('permits')?.years ?? [];
  const ps = permitSummary(years, BUILD_FROM);
  const stats: Tile[] = [];
  const more = { href: `${base}history/construction/`, link: 'New homes since 2000' };
  if (ps) {
    stats.push({
      figure: `${Math.round(ps.avg)} a year`, label: `new homes permitted, ${ps.first} to ${ps.last}`,
      detail: `${fmtN(ps.units)} in all, from ${ps.low.units} in ${ps.low.year} to ${ps.high.units} in ${ps.high.year}. Nearly all are single-family houses.`, ...more,
    });
  }
  // ZIP 22727 against the county: the share of today's homes built in 2000 or later (ACS, #99).
  const census = load('census');
  const zip = census?.geos['zcta-22727'] ? newerShare(census.geos['zcta-22727']) : null;
  const cty = census?.geos.county ? newerShare(census.geos.county) : null;
  if (zip && cty) {
    stats.push({
      figure: `${zip.pct}%`, label: `of homes in ZIP 22727 were built in 2000 or later`,
      detail: `About ${fmtN(zip.newer)} of ${fmtN(zip.total)} (± ${fmtN(zip.moe)}): ${fmtN(zip.d2000)} from the 2000s, ${fmtN(zip.d2010)} from the 2010s, ${fmtN(zip.d2020)} since 2020. County-wide: ${cty.pct}%. Census ACS ${census!.meta.period} estimates.`,
      href: `${base}zip/22727/`, link: 'ZIP 22727',
    });
  }
  // New homes per year from the slowest stretch to now, headlined by the recent pace against that low; the full
  // run since 2000 stays on the construction history page.
  const pace = recentPace(years.filter((y) => y.year >= 2000));
  const recent = pace ? years.filter((y) => y.year >= Math.min(pace.low.from, pace.recent.to - 9)) : [];
  const homes = pace && recent.length ? {
    ...chartWords('homes-recent'), id: 'homes-recent',
    title: `${Math.round(pace.recent.avg)} new homes a year in ${pace.recent.from}–${pace.recent.to}${pace.ratio ? `, ${paceWords(pace.ratio)} the ${pace.low.from}–${pace.low.to} low` : ''}`,
    label: `Bar chart of new homes authorized per year in Madison County, ${recent[0].year} to ${recent.at(-1)!.year}, rising from ${Math.round(pace.low.avg)} a year in ${pace.low.from}–${pace.low.to} to ${Math.round(pace.recent.avg)} a year in ${pace.recent.from}–${pace.recent.to}.`,
    points: recent.map((y) => ({ x: y.year, v: y.units_total, flag: y.imputed ? ('imputed' as const) : undefined })),
    source: { name: source('bps').name, url: source('bps').url },
    href: more.href, link: 'Every year since 2000',
  } : null;
  const areas = load('areas');
  const drive = load('drive');
  const AREA_LABEL: Record<string, string> = { west: 'Toward the Blue Ridge', town: 'In town', east: 'East of town, ZIP 22727', other: 'Elsewhere in the county' };
  const examples = BUILD.examples.map((e) => {
    const place = e.place ? places.find((p) => p.id === e.place) : undefined;
    if (e.place && !place) throw new Error(`src/content/build.yaml: unknown place ${e.place}`);
    return {
      address: e.address,
      price: `${e.status === 'sold' ? 'Sold for' : 'Listed at'} ${usd(e.price)}`,
      when: `${e.status === 'sold' ? 'Sold' : 'Listed'} ${fmtDate(e.date.slice(0, 7))}`,
      facts: [`${e.acres.toLocaleString('en-US')} acres`, e.sqft ? `${fmtN(e.sqft)} sq ft` : '', e.built ? `built ${e.built}` : ''].filter(Boolean).join(' · '),
      perAcre: `${usdRound(e.price / e.acres)} per acre, house included`,
      note: e.note,
      place: place ? { name: place.name, href: `${base}places/#${slugOf(place)}` } : null,
      zillow: e.zillow,
      ...whereIs(e.parcel),
    };
  }).sort((a, b) => Number(b.west) - Number(a.west));
  /** Where an estate sits: area, estimated drive to town and a parcel lookup link, from its tax map ID. */
  function whereIs(parcel?: string) {
    if (!parcel) return { west: false, where: null, parcelHref: null };
    const ar = areas?.parcels[parcel]?.ar;
    const min = drive?.parcels[parcel]?.min;
    const bits = [ar ? AREA_LABEL[ar] : '', typeof min === 'number' ? `about ${Math.max(1, Math.round(min))} min to town (estimated drive)` : ''].filter(Boolean);
    return { west: ar === 'west', where: bits.length ? bits.join(' · ') : null, parcelHref: `${base}parcels/?q=${encodeURIComponent(parcel)}` };
  }
  return {
    heading: BUILD.heading, intro: BUILD.intro, note: BUILD.note, checked: fmtDay(BUILD.checked), stats, homes, examples,
    lcs: { text: BUILD.lcs, href: PUBLISHER_URL },
    official: ['building', 'zoning', 'planning'].map((k) => source(k)),
  };
}

/**
 * "What the county allows": zoning minimums for the main rural districts and the steps to a building permit, from
 * src/content/allows.yaml. Every step links to its office; throws on an unknown source key.
 */
export function allowsBlock() {
  return {
    heading: ALLOWS.heading, intro: ALLOWS.intro, note: ALLOWS.note, checked: fmtDay(ALLOWS.checked),
    districts: ALLOWS.districts,
    steps: ALLOWS.steps.map((s) => ({ ...s, source: source(s.source), also: (s.also ?? []).map((k) => source(k)) })),
    ordinance: source(ALLOWS.ordinance),
    cta: { ...ALLOWS.cta, source: source(ALLOWS.cta.source) },
  };
}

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

const landSalesText = z.string().min(1);
const landSalesCopy = readYaml('src/content/home-land-sales.yaml', z.object({
  heading: landSalesText, county: landSalesText, zip: landSalesText, focus: landSalesText, latest: landSalesText,
  count: landSalesText, median: landSalesText, thin: landSalesText, empty: landSalesText, browse: landSalesText,
  source: landSalesText, coverage: landSalesText, limitations: landSalesText, unknown: landSalesText,
}));

function homeLandSales(
  base: string,
  sales: NonNullable<ReturnType<typeof load<'sales'>>>,
  areas: Parameters<typeof landSaleHighlights>[1],
  span: string,
) {
  const copy = landSalesCopy;
  const headings = { '': copy.county, zip: copy.zip, west: copy.focus };
  const scopes = landSaleHighlights(sales.transactions, areas).map((scope) => ({
    area: scope.area,
    heading: headings[scope.area],
    href: `${base}sales/?${scope.query}`,
    count: fmtN(scope.count),
    hasSales: scope.count > 0,
    median: scope.median === null ? null : usd(scope.median),
    latest: scope.latest.map((sale) => {
      const perAcre = salePricePerAcre(sale);
      return {
        date: fmtDate(sale.date),
        acres: sale.total_acreage !== null && sale.acreage_complete ? `${sale.total_acreage.toLocaleString('en-US')} ac` : '—',
        price: usd(sale.price),
        perAcre: perAcre !== null && perAcre > 0 ? usd(perAcre) : null,
      };
    }),
  }));
  return { copy, scopes, source: source('salesData'), span };
}

/** The homepage map's opening frame: the ZIP's [west, south, east, north] grown to take in every lot for sale, with a
 * small margin (about half a mile) so a lot at the edge is not drawn half off the map. */
function lotView(b: number[], lots: { geometry: { coordinates: [number, number] } }[]) {
  const m = 0.008;
  return lots.reduce((v, { geometry: { coordinates: [x, y] } }) => [Math.min(v[0], x - m), Math.min(v[1], y - m), Math.max(v[2], x + m), Math.max(v[3], y + m)], b)
    .map((n) => +n.toFixed(4));
}
