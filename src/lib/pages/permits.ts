// Building permits: new homes a year, what they cost to build, and the counties side by side. The page on permits, the
// homepage and the growth page take their permit charts and tables from here.
import { HOME, load, regionCounties } from '../data';
import { cleanYears, compareCost, costOutliers, costPerHome, costPoints, deflator, pooledCost, realPooledCost, STATE, yearSpan } from '../figures/build-cost';
import type { Point, Series } from '../figures/charts';
import { fmtN, listNames, monthYear, usd, usdRound } from '../figures/format';
import { byDecade, housesImputed, PERMITS_PAGE, paceWords, recentPace, type HouseYear, type PermitYear } from '../figures/permits';
import { chartWords } from '../site/charts';
import { chartSource } from '../site/sources';

type Permits = NonNullable<ReturnType<typeof load<'permits'>>>;
type Years = Permits['years'];

/** New homes per year as chart points, with the years the Census Bureau filled in flagged. */
const homePoints = (years: Years): Point[] => years.map((y) => ({ x: y.year, v: y.units_total, flag: y.imputed ? 'imputed' : undefined }));

/** Everything the permits page shows. Null until permit data is imported. */
export function permitsData() {
  const permits = load('permits');
  const years = permits?.years ?? [];
  if (!permits || !years.length) return null;
  const first = years[0].year, last = years.at(-1)!.year;
  const by = (pick: (a: number, b: number) => boolean) => years.reduce((a, y) => (pick(y.units_total, a.units_total) ? y : a));
  const imputed = years.filter((y) => y.imputed).map((y) => y.year);
  // Today's dollars (#98): the Census construction price index, restated to its latest full year.
  const prices = load('build_prices');
  const defl = prices ? deflator(prices.years) : null;
  return {
    meta: permits.meta, first, last, ...countyHouses(permits),
    total: years.reduce((s, y) => s + y.units_total, 0).toLocaleString('en-US'),
    peak: by((a, b) => a > b), low: by((a, b) => a < b),
    chart: {
      ...chartWords('permits-by-year'), id: 'permits-by-year',
      label: `Bar chart of new housing units authorized per year, ${first} to ${last}. The tables at the end of the page list every value.`,
      points: homePoints(years), source: chartSource('bps'), valueName: 'Units',
    },
    cost: costChart(years),
    real: defl ? realCostChart(years, defl) : null,
    compare: permits.compare ? compareChart(permits.compare) : null,
    decades: decadeRows(years, defl),
    newestFirst: yearRows(years),
    coverage: `the county reported in ${years.length - imputed.length} of ${years.length} years${imputed.length ? `; ${imputed.join(' and ')} were imputed by the Census Bureau` : ''}`,
  };
}

/**
 * The counties side by side: the chart of new houses per year, and a table of the latest full years with the current
 * year so far beside the same months a year earlier, and the chart of cost per house. Madison first, then the counties
 * the site covers, then the rest.
 */
function countyHouses(permits: Permits) {
  const region = regionCounties().map((c) => c.fips);
  const rank = (k: string) => (region.includes(k) ? region.indexOf(k) : region.length);
  const counties = Object.entries(permits.compare ?? {}).filter(([k]) => k !== STATE).sort(([a], [b]) => rank(a) - rank(b))
    .map(([fips, c]) => ({ fips, short: c.name, name: `${c.name} County`, home: fips === HOME.fips, years: c.years }));
  if (!counties.length) return { houses: null, table: null, houseCosts: null };
  const ytd = permits.ytd;
  const cell = (n: number, reported: number) => `${fmtN(n)}${reported < n ? '*' : ''}`;
  const month = ytd && monthYear(ytd.through).slice(0, 3);
  const span = ytd && (month === 'Jan' ? 'Jan' : `Jan–${month}`);
  return {
    houses: housesByCountyChart(counties),
    houseCosts: costByCountyChart(counties),
    table: {
      years: counties[0].years.slice(-3).map((y) => y.year),
      ytd: ytd && { now: `${span} ${ytd.year}`, before: `${span} ${ytd.year - 1}` },
      rows: counties.map((c) => {
        const t = ytd?.counties[c.fips];
        return { name: c.name, home: c.home, years: c.years.slice(-3).map((y) => cell(y.units_1, y.reported_1)),
          before: t ? cell(t.before_1, t.before_reported_1) : '—', now: t ? cell(t.units_1, t.reported_1) : '—' };
      }),
    },
  };
}

/** Declared cost per new home by year, with the recent average for the text beside it. */
function costChart(years: Years) {
  const recent = pooledCost(cleanYears(years).slice(-3));
  return {
    ...chartWords('cost-per-home'), id: 'cost-per-home',
    label: `Bar chart of declared construction cost per new home by year, ${years[0].year} to ${years.at(-1)!.year}. The tables at the end of the page list every value.`,
    points: costPoints(years), source: chartSource('bps'), valueName: 'Cost per home',
    outliers: [...costOutliers(years)].sort(),
    recent: recent ? { cost: usdRound(recent.cost), span: yearSpan(recent), units: fmtN(recent.units) } : null,
  };
}

/** Cost per home as declared and in today's building costs. */
function realCostChart(years: Years, defl: ReturnType<typeof deflator>) {
  const points = costPoints(years);
  return {
    ...chartWords('cost-per-home-real'), id: 'cost-per-home-real',
    label: `Line chart of declared construction cost per new home by year, as declared and in ${defl.year} building costs.`,
    series: [
      { name: 'As declared', points },
      { name: `In ${defl.year} building costs`, highlight: true, points: points.map((p) => ({ ...p, v: p.v === null ? null : Math.round(defl.adjust(p.v, Number(p.x)) ?? NaN) || null })) },
    ],
    source: chartSource('cpiuc'), lead: realLead(cleanYears(years), defl),
  };
}

/** Cost per new house in Madison, its neighbors and Virginia. */
function compareChart(places: NonNullable<Permits['compare']>) {
  const cmp = compareCost(places);
  return cmp && {
    ...chartWords('cost-per-home-compare'), id: 'cost-per-home-compare',
    label: `Bar chart of declared construction cost per new single-family house, ${cmp.from} to ${cmp.to}, Madison against neighboring counties and Virginia.`,
    rows: cmp.rows.map((r) => ({ label: r.name, v: r.cost === null ? null : Math.round(r.cost / 100) * 100, highlight: r.k === HOME.fips,
      note: `${fmtN(r.units)} houses${r.years < 3 ? ` in ${r.years} reported year${r.years === 1 ? '' : 's'}` : ''}${r.k === STATE ? `, ${r.reportedPct}% reported by the localities` : ''}` })),
    lead: compareLead(cmp), source: chartSource('bps'),
  };
}

/** Table rows by decade. Cost per home uses the decade's reported, non-outlier years only (#98). */
function decadeRows(years: Years, defl: ReturnType<typeof deflator> | null) {
  const clean = cleanYears(years);
  return byDecade(years).map((d) => {
    const start = Number(d.decade.slice(0, 4));
    const ys = clean.filter((y) => y.year >= start && y.year < start + 10);
    const p = pooledCost(ys), real = defl ? realPooledCost(ys, defl) : null;
    return { ...d, yearsText: `${d.years}${d.imputed ? ` (${d.imputed} imputed)` : ''}`, unitsText: d.units.toLocaleString('en-US'),
      costText: p ? usdRound(p.cost) : '—', costNote: p && p.years.length < d.years ? `${p.years.length} of ${d.years} years` : '',
      realText: real ? usdRound(real) : '—' };
  });
}

/** Table rows for every year, newest first. */
function yearRows(years: Years) {
  const outliers = costOutliers(years);
  return [...years].reverse().map((y) => {
    const c = costPerHome(y);
    return { ...y, costText: c === null ? '—' : usd(c), outlier: outliers.has(y.year) };
  });
}

/**
 * Homepage: new homes per year from the slowest stretch to now, headlined by the recent pace against that low. The
 * full run since 2000 stays on the permits page.
 */
export function recentHomesChart(years: Years, base: string) {
  const pace = recentPace(years.filter((y) => y.year >= 2000));
  const recent = pace ? years.filter((y) => y.year >= Math.min(pace.low.from, pace.recent.to - 9)) : [];
  return pace && recent.length ? {
    ...chartWords('homes-recent'), id: 'homes-recent',
    title: `${Math.round(pace.recent.avg)} new homes a year in ${pace.recent.from}–${pace.recent.to}${pace.ratio ? `, ${paceWords(pace.ratio)} the ${pace.low.from}–${pace.low.to} low` : ''}`,
    label: `Bar chart of new homes authorized per year in Madison County, ${recent[0].year} to ${recent.at(-1)!.year}, rising from ${Math.round(pace.low.avg)} a year in ${pace.low.from}–${pace.low.to} to ${Math.round(pace.recent.avg)} a year in ${pace.recent.from}–${pace.recent.to}.`,
    points: homePoints(recent), source: chartSource('bps'),
    href: `${base}${PERMITS_PAGE}`, link: 'Every year since 2000',
  } : null;
}

/** "New houses authorized each year, by county": one line per county given, the home county highlighted. */
export function housesByCountyChart(counties: { short: string; name: string; home: boolean; years: HouseYear[] }[]) {
  const span = counties[0].years;
  return {
    ...chartWords('houses-region'), id: 'houses-region',
    label: `Line chart of new single-family houses authorized per year in ${listNames(counties.map((c) => c.name))}, ${span[0].year} to ${span.at(-1)!.year}.`,
    series: counties.map((c): Series => ({ name: c.short, highlight: c.home,
      points: c.years.map((y) => ({ x: y.year, v: y.units_1, flag: housesImputed(y) ? 'imputed' : undefined })) })),
    source: chartSource('bps'),
  };
}

/**
 * "Cost per new house each year, by county": one line per county given, the home county highlighted. Years that look
 * booked in the wrong year are gaps, named in `leftOut` for the text beside the chart.
 */
export function costByCountyChart(counties: { short: string; name: string; home: boolean; years: (HouseYear & { value_1: number })[] }[]) {
  const span = counties[0].years;
  const costs = counties.map((c) => {
    const years = c.years.map((y): PermitYear => ({ year: y.year, units_total: y.units_1, value_total: y.value_1, imputed: housesImputed(y) }));
    return { ...c, points: costPoints(years), outliers: [...costOutliers(years)].sort() };
  });
  return {
    ...chartWords('cost-region'), id: 'cost-region',
    label: `Line chart of declared construction cost per new single-family house by year in ${listNames(counties.map((c) => c.name))}, ${span[0].year} to ${span.at(-1)!.year}.`,
    series: costs.map((c): Series => ({ name: c.short, highlight: c.home, points: c.points })),
    source: chartSource('bps'),
    leftOut: costs.filter((c) => c.outliers.length).map((c) => `${c.short} ${listNames(c.outliers.map(String))}`).join('; '),
  };
}

const signed = (n: number) => `${n > 0 ? '+' : ''}${n}%`;

/** The sentence on cost per home before and after building-cost inflation: three reported years ending 2018 against the latest three. */
function realLead(clean: Parameters<typeof cleanYears>[0], defl: ReturnType<typeof deflator>): string | null {
  const base = clean.filter((y) => y.year <= 2018).slice(-3), now = clean.slice(-3);
  const a = realPooledCost(base, defl), b = realPooledCost(now, defl), na = pooledCost(base), nb = pooledCost(now);
  if (!a || !b || !na || !nb || na.to >= nb.from) return null;
  const nominal = Math.round((nb.cost / na.cost - 1) * 100), real = Math.round((b / a - 1) * 100);
  const reading = Math.abs(real) <= 5
    ? 'about level: the rise tracks what building a house costs nationally'
    : real > 0 ? 'so homes declared here grew costlier faster than building costs did' : 'so building costs rose faster than the values declared here';
  return `Declared cost per home ${nominal >= 0 ? 'rose' : 'fell'} ${Math.abs(nominal)}% from ${yearSpan(na)} to ${yearSpan(nb)}. In ${defl.year} building costs (the Census price index of new single-family houses under construction), it went from ${usdRound(a)} to ${usdRound(b)}, ${signed(real)}, ${reading}.`;
}

/** The sentence comparing Madison's cost per new house with Virginia's and its rank among the places shown. */
function compareLead(cmp: NonNullable<ReturnType<typeof compareCost>>): string | null {
  const m = cmp.rows.find((r) => r.k === HOME.fips), va = cmp.rows.find((r) => r.k === STATE);
  if (!m?.cost || !va?.cost) return null;
  const counties = cmp.rows.filter((r) => r.k !== STATE && r.cost !== null);
  const rank = counties.findIndex((r) => r.k === HOME.fips) + 1;
  const diff = Math.round((m.cost / va.cost - 1) * 100);
  return `From ${cmp.from} to ${cmp.to}, a new single-family house in Madison County was declared at ${usdRound(m.cost)}, ${Math.abs(diff)}% ${diff >= 0 ? 'above' : 'below'} the Virginia average of ${usdRound(va.cost)}, the ${['', 'highest', 'second highest', 'third highest'][rank] ?? `number ${rank}`} of the ${counties.length} counties shown.`;
}
