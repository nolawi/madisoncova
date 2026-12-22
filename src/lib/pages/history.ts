// The history pages: facts by county for /history/, and the page on the Black population (census and ACS). Building permits are in permits.ts.
import { HOME, load } from '../data';
import { moe, reliability, share } from '../figures/census';
import { fmtN } from '../figures/format';
import { change, decennialRows } from '../figures/history';
import type { Fact } from '../site/facts';
import { counties } from './region';

/** /history/: the facts under each county, Madison first. Counties without a fact are left out. */
export function historyByCounty(facts: Fact[]) {
  return counties().map((c) => ({
    fips: c.fips, name: c.name, around: c.home ? null : c.around, facts: facts.filter((f) => (f.county ?? HOME.fips) === c.fips),
  })).filter((c) => c.facts.length);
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
