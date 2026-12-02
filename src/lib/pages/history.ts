// The data-backed history pages: new construction (building permits) and the Black population (census and ACS).
import { load } from '../data';
import { moe, reliability, share } from '../figures/census';
import { costPerHome, costOutliers, costPoints, cleanYears, pooledCost, yearSpan } from '../figures/build';
import { fmtN, usd, usdRound } from '../figures/format';
import { byDecade, change, decennialRows } from '../figures/history';
import { chartWords } from '../site/charts';
import { source } from '../site/sources';

export function constructionData() {
  const permits = load('permits');
  const years = permits?.years ?? [];
  if (!permits || !years.length) return null;
  const by = (pick: (a: number, b: number) => boolean) => years.reduce((a, y) => (pick(y.units_total, a.units_total) ? y : a));
  const imputed = years.filter((y) => y.imputed).map((y) => y.year);
  const outliers = costOutliers(years);
  const clean = cleanYears(years);
  const recent = pooledCost(clean.slice(-3));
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
      return { ...d, yearsText: `${d.years}${d.imputed ? ` (${d.imputed} imputed)` : ''}`, unitsText: d.units.toLocaleString('en-US'),
        costText: p ? usdRound(p.cost) : '—', costNote: p && p.years.length < d.years ? `${p.years.length} of ${d.years} years` : '' };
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
    newestFirst: [...years].reverse().map((y) => {
      const c = costPerHome(y);
      return { ...y, costText: c === null ? '—' : usd(c), costFlag: outliers.has(y.year) ? 'outlier' : y.imputed ? 'imputed' : null };
    }),
    coverage: `the county reported in ${years.length - imputed.length} of ${years.length} years${imputed.length ? `; ${imputed.join(' and ')} were imputed by the Census Bureau` : ''}`,
  };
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
      rows: [['Madison County', census.geos.county], ['ZIP 22727 area (ZCTA)', census.geos['zcta-22727']]].map(([label, g]) => {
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
