// The data-backed history pages: new construction (building permits) and the Black population (census and ACS).
import { load } from '../data';
import { moe, reliability, share } from '../figures/census';
import { fmtN } from '../figures/format';
import { byDecade, change, decennialRows } from '../figures/history';

/** Chart geometry for the permits bar chart (SVG units). */
const W = 900, H = 260, L = 44, B = 28, T = 10;

export function constructionData() {
  const permits = load('permits');
  const years = permits?.years ?? [];
  if (!permits || !years.length) return null;
  const max = Math.max(1, ...years.map((y) => y.units_total));
  const bw = (W - L) / years.length;
  const by = (pick: (a: number, b: number) => boolean) => years.reduce((a, y) => (pick(y.units_total, a.units_total) ? y : a));
  const imputed = years.filter((y) => y.imputed).map((y) => y.year);
  return {
    meta: permits.meta,
    first: years[0].year, last: years.at(-1)!.year,
    total: years.reduce((s, y) => s + y.units_total, 0).toLocaleString('en-US'),
    peak: by((a, b) => a > b), low: by((a, b) => a < b),
    chart: {
      viewBox: `0 0 ${W} ${H}`,
      grid: [0, 0.5, 1].map((f) => ({ x1: L, x2: W, y: T + (1 - f) * (H - T - B), labelX: L - 6, label: Math.round(max * f) })),
      bars: years.map((y, i) => {
        const h = (y.units_total / max) * (H - T - B);
        return {
          x: L + i * bw + 2, y: H - B - h, w: bw - 4, h, imputed: y.imputed,
          title: `${y.year}: ${y.units_total} units${y.imputed ? ' (imputed)' : ''}`,
          tick: y.year % 5 === 0 ? { x: L + i * bw + bw / 2, y: H - 8, label: y.year } : null,
        };
      }),
    },
    decades: byDecade(years).map((d) => ({ ...d, yearsText: `${d.years}${d.imputed ? ` (${d.imputed} imputed)` : ''}`, unitsText: d.units.toLocaleString('en-US') })),
    newestFirst: [...years].reverse(),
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
