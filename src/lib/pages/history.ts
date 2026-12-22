// The history pages: facts by county for /history/, and the data-backed pages on new construction (building permits) and the Black population (census and ACS).
import { HOME, load } from '../data';
import { moe, reliability, share } from '../figures/census';
import { compareCost, costPerHome, costOutliers, costPoints, cleanYears, deflator, pooledCost, realPooledCost, yearSpan } from '../figures/build';
import { fmtN, usd, usdRound } from '../figures/format';
import { byDecade, change, decennialRows } from '../figures/history';
import { chartWords } from '../site/charts';
import type { Fact } from '../site/facts';
import { source } from '../site/sources';
import { counties } from './region';

/** /history/: the facts under each county, Madison first. Counties without a fact are left out. */
export function historyByCounty(facts: Fact[]) {
  return counties().map((c) => ({
    fips: c.fips, name: c.name, around: c.home ? null : c.around, facts: facts.filter((f) => (f.county ?? HOME.fips) === c.fips),
  })).filter((c) => c.facts.length);
}

export function constructionData() {
  const permits = load('permits');
  const years = permits?.years ?? [];
  if (!permits || !years.length) return null;
  const by = (pick: (a: number, b: number) => boolean) => years.reduce((a, y) => (pick(y.units_total, a.units_total) ? y : a));
  const imputed = years.filter((y) => y.imputed).map((y) => y.year);
  const outliers = costOutliers(years);
  const clean = cleanYears(years);
  const recent = pooledCost(clean.slice(-3));
  // Today's dollars (#98): the Census construction price index, restated to its latest full year.
  const prices = load('build_prices');
  const defl = prices ? deflator(prices.years) : null;
  const cmp = permits.compare ? compareCost(permits.compare, '51') : null;
  return {
    meta: permits.meta,
    first: years[0].year, last: years.at(-1)!.year,
    total: years.reduce((s, y) => s + y.units_total, 0).toLocaleString('en-US'),
    peak: by((a, b) => a > b), low: by((a, b) => a < b),
    chart: {
      ...chartWords('permits-by-year'),
      id: 'permits-by-year',
      label: `Bar chart of new housing units authorized per year, ${years[0].year} to ${years.at(-1)!.year}. The tables below list every value.`,
      points: years.map((y) => ({ x: y.year, v: y.units_total, flag: y.imputed ? ('imputed' as const) : undefined })),
      source: { name: source('bps').name, url: source('bps').url },
      valueName: 'Units',
    },
    decades: byDecade(years).map((d) => {
      // Cost per home for the decade from its reported, non-outlier years only (#98).
      const start = Number(d.decade.slice(0, 4));
      const p = pooledCost(clean.filter((y) => y.year >= start && y.year < start + 10));
      const pys = clean.filter((y) => y.year >= start && y.year < start + 10);
      const real = defl ? realPooledCost(pys, defl) : null;
      return { ...d, yearsText: `${d.years}${d.imputed ? ` (${d.imputed} imputed)` : ''}`, unitsText: d.units.toLocaleString('en-US'),
        costText: p ? usdRound(p.cost) : '—', costNote: p && p.years.length < d.years ? `${p.years.length} of ${d.years} years` : '',
        realText: real ? usdRound(real) : '—' };
    }),
    cost: {
      ...chartWords('cost-per-home'), id: 'cost-per-home',
      label: `Bar chart of declared construction cost per new home by year, ${years[0].year} to ${years.at(-1)!.year}. The table below lists every value.`,
      points: costPoints(years),
      source: { name: source('bps').name, url: source('bps').url },
      valueName: 'Cost per home',
      outliers: [...outliers].sort(),
      recent: recent ? { cost: usdRound(recent.cost), span: yearSpan(recent), units: fmtN(recent.units) } : null,
    },
    real: defl ? {
      ...chartWords('cost-per-home-real'), id: 'cost-per-home-real', year: defl.year,
      label: `Line chart of declared construction cost per new home by year, as declared and in ${defl.year} building costs.`,
      series: [
        { name: 'As declared', points: costPoints(years) },
        { name: `In ${defl.year} building costs`, highlight: true, points: costPoints(years).map((p) => ({ ...p, v: p.v === null ? null : Math.round(defl.adjust(p.v, Number(p.x)) ?? NaN) || null })) },
      ],
      source: { name: source('cpiuc').name, url: source('cpiuc').url },
      lead: realLead(clean, defl),
    } : null,
    compare: cmp ? {
      ...chartWords('cost-per-home-compare'), id: 'cost-per-home-compare',
      span: `${cmp.from}–${cmp.to}`,
      label: `Bar chart of declared construction cost per new single-family house, ${cmp.from} to ${cmp.to}, Madison against neighboring counties and Virginia.`,
      rows: cmp.rows.map((r) => ({ label: r.name, v: r.cost === null ? null : Math.round(r.cost / 100) * 100, highlight: r.k === HOME.fips,
        note: `${fmtN(r.units)} houses${r.years < 3 ? ` in ${r.years} reported year${r.years === 1 ? '' : 's'}` : ''}${r.k === '51' ? `, ${r.reportedPct}% reported by the localities` : ''}` })),
      table: cmp.rows.map((r) => ({ name: r.name, cost: r.cost === null ? '—' : usd(r.cost), units: fmtN(r.units), years: r.years, focus: r.k === HOME.fips })),
      lead: compareLead(cmp),
      source: { name: source('bps').name, url: source('bps').url },
    } : null,
    newestFirst: [...years].reverse().map((y) => {
      const c = costPerHome(y);
      return { ...y, costText: c === null ? '—' : usd(c), costFlag: outliers.has(y.year) ? 'outlier' : y.imputed ? 'imputed' : null };
    }),
    coverage: `the county reported in ${years.length - imputed.length} of ${years.length} years${imputed.length ? `; ${imputed.join(' and ')} were imputed by the Census Bureau` : ''}`,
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
  const m = cmp.rows.find((r) => r.k === HOME.fips), va = cmp.rows.find((r) => r.k === '51');
  if (!m?.cost || !va?.cost) return null;
  const counties = cmp.rows.filter((r) => r.k !== '51' && r.cost !== null);
  const rank = counties.findIndex((r) => r.k === HOME.fips) + 1;
  const diff = Math.round((m.cost / va.cost - 1) * 100);
  return `From ${cmp.from} to ${cmp.to}, a new single-family house in Madison County was declared at ${usdRound(m.cost)}, ${Math.abs(diff)}% ${diff >= 0 ? 'above' : 'below'} the Virginia average of ${usdRound(va.cost)}, the ${['', 'highest', 'second highest', 'third highest'][rank] ?? `number ${rank}`} of the ${counties.length} counties shown.`;
}

const pct1 = (n: number) => `${n.toFixed(1)}%`;

export function blackPopulationData() {
  const dec = load('decennial');
  const census = load('census');
  const rows = dec ? decennialRows(dec.counts) : [];
  const latest = rows.at(-1);
  const ch = change(rows, 'black'), chTotal = change(rows, 'total');
  return {
    decennial: dec && latest ? {
      meta: dec.meta,
      lead: `The census counted ${fmtN(latest.black)} residents who reported their race as Black or African American alone in ${latest.year}, ${pct1(latest.pct)} of the county's ${fmtN(latest.total)} people.`,
      change: ch && chTotal
        ? ` That is ${fmtN(Math.abs(ch.diff))} ${ch.diff < 0 ? 'fewer' : 'more'} than in ${rows[0].year} (${ch.pct}%), while the total population ${chTotal.diff < 0 ? 'fell' : 'grew'} by ${fmtN(Math.abs(chTotal.diff))}.`
        : null,
      rows: rows.map((r) => ({ year: r.year, total: fmtN(r.total), black: fmtN(r.black), pct: pct1(r.pct), blackNH: fmtN(r.blackNH), pctNH: pct1(r.pctNH) })),
    } : null,
    acs: census ? {
      meta: census.meta,
      rows: [['Madison County', census.geos.county], [`ZIP ${HOME.zip} area (ZCTA)`, census.geos[HOME.zcta]]].map(([label, g]) => {
        const geo = g as NonNullable<typeof census.geos.county>;
        const s = share(geo.B02001_003, geo.B02001_001);
        const r = reliability(geo.B02001_003);
        return {
          label: label as string,
          total: fmtN(geo.B02001_001?.e), totalMoe: moe(geo.B02001_001),
          black: fmtN(geo.B02001_003?.e), blackMoe: moe(geo.B02001_003), caution: r && r !== 'ok' ? r : null,
          share: s.pct !== null ? `${s.pct}%` : '—', shareMoe: s.moe !== null ? `± ${s.moe} points` : '',
        };
      }),
    } : null,
  };
}
