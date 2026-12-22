// The homepage's "What gets built here" section.
import { HOME, load } from '../../data';
import { newerShare } from '../../figures/census';
import { fmtDate, fmtDay, fmtN, usd, usdRound } from '../../figures/format';
import { PERMITS_PAGE, permitSummary } from '../../figures/permits';
import { BUILD } from '../../site/build';
import { slugOf, type Place } from '../../site/places';
import { PUBLISHER_URL } from '../../site/seo';
import { source } from '../../site/sources';
import { recentHomesChart } from '../permits';
import { builtNearby } from '../region';
import { BUILD_FROM, type Tile } from './tile';

/**
 * "What gets built here": new homes permitted per year and their construction cost (Census permits), plus the
 * example estates from src/content/build.yaml, each linking to Zillow. Throws on an unknown place id.
 */
export function buildBlock(places: Place[], base: string) {
  const years = load('permits')?.years ?? [];
  const ps = permitSummary(years, BUILD_FROM);
  const stats: Tile[] = [];
  if (ps) {
    stats.push({
      figure: `${Math.round(ps.avg)} a year`, label: `new homes permitted, ${ps.first} to ${ps.last}`,
      detail: `${fmtN(ps.units)} in all, from ${ps.low.units} in ${ps.low.year} to ${ps.high.units} in ${ps.high.year}. Nearly all are single-family houses.`,
      href: `${base}${PERMITS_PAGE}`, link: 'New homes since 2000',
    });
  }
  // ZIP 22727 against the county: the share of today's homes built in 2000 or later (ACS, #99).
  const census = load('census');
  const zip = census?.geos[HOME.zcta] ? newerShare(census.geos[HOME.zcta]) : null;
  const cty = census?.geos.county ? newerShare(census.geos.county) : null;
  if (zip && cty) {
    stats.push({
      figure: `${zip.pct}%`, label: `of homes in ZIP ${HOME.zip} were built in 2000 or later`,
      detail: `About ${fmtN(zip.newer)} of ${fmtN(zip.total)} (± ${fmtN(zip.moe)}): ${fmtN(zip.d2000)} from the 2000s, ${fmtN(zip.d2010)} from the 2010s, ${fmtN(zip.d2020)} since 2020. County-wide: ${cty.pct}%. Census ACS ${census!.meta.period} estimates.`,
      href: `${base}zip/${HOME.zip}/`, link: `ZIP ${HOME.zip}`,
    });
  }
  stats.push(...builtNearby(base));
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
    heading: BUILD.heading, intro: BUILD.intro, note: BUILD.note, checked: fmtDay(BUILD.checked), stats, homes: recentHomesChart(years, base), examples,
    lcs: { text: BUILD.lcs, href: PUBLISHER_URL },
    official: ['building', 'zoning', 'planning'].map((k) => source(k)),
  };
}
