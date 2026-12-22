// The home county beside the counties next door (pipeline/sources.yaml `region`), for the market, growth and home pages.
import { edgeZips, HOME, load, regionCounties } from '../data';
import { newerShare } from '../figures/build';
import { fmtDay, fmtN, homeValue, listNames, monthYear, pct, usd } from '../figures/format';
import { STATUS_LABEL } from '../figures/growth';
import { housePace, populationGrowth, soldByYear } from '../figures/region';
import { chartWords } from '../site/charts';
import { GROWTH_NEARBY } from '../site/growth-nearby';
import { source } from '../site/sources';

/** Each county with the places visitors know it by: "Stanardsville and Dyke" for Greene. */
export const counties = () => regionCounties().map((c) => ({
  fips: c.fips, short: c.short, name: `${c.short} County`, home: c.role === 'home',
  around: c.places ? listNames(c.zips.map((z) => c.places![z])) : c.town ?? null,
}));

/** Market page: homes sold per year by county, and the typical home value in each focus ZIP. */
export function marketNearby() {
  const closed = load('closed_sales');
  const sold = closed ? counties().flatMap((c) => {
    const months = c.home ? closed.months : closed.neighbors[c.fips]?.months;
    return months ? [{ ...c, ...soldByYear(months), through: months.at(-1)!.month }] : [];
  }) : [];
  const zips = load('market_zip')?.series ?? {};
  const values = [{ zip: HOME.zip, place: 'Madison' }, ...edgeZips()].flatMap(({ zip, place }) => {
    const t = zips[zip]?.available ? zips[zip].trailing : undefined;
    return t ? [{ zip, place, home: zip === HOME.zip, month: t.latest_month, value: homeValue(t.latest_value), y1: pct(t.change_1y?.pct) || '—', y5: pct(t.change_5y?.pct) || '—', y10: pct(t.change_10y?.pct) || '—' }] : [];
  });
  const census = load('census');
  return {
    sold: sold.length > 1 ? {
      years: sold[0].years.map((y) => y.year), through: monthYear(sold[0].through),
      rows: sold.map((r) => ({ name: r.name, around: r.around, home: r.home, counts: r.years.map((y) => fmtN(y.sold)),
        median: r.median ? `${usd(r.median.value)} (${monthYear(r.median.month)}, ${r.median.sold} sales)` : '—' })),
    } : null,
    values: values.length > 1 ? { month: monthYear(values[0].month), rows: values } : null,
    census: census ? counties().flatMap((c) => {
      const data = census.geos[c.home ? 'county' : `county-${c.fips}`];
      return data ? [{ key: c.home ? 'county' : `county-${c.fips}`, label: c.name, data }] : [];
    }) : [],
  };
}

/** Growth page: population and new houses by county, the houses chart, and projects next door. */
export function growthNearby() {
  const pop = load('population_region');
  const permits = load('permits')?.compare;
  if (!pop || !permits) return null;
  const rows = counties().flatMap((c) => {
    const p = pop.counties[c.fips], years = permits[c.fips]?.years;
    const now = years && housePace(years), before = now && housePace(years, 5, now.from - 1);
    return p && years && now && before ? [{ ...c, pop: populationGrowth(p), now, before, years }] : [];
  });
  const first = rows[0];
  if (!first) return null;
  const pace = (p: { avg: number; imputed: number }) => `${fmtN(p.avg)}${p.imputed ? '*' : ''}`;
  return {
    popYear: first.pop.year, now: `${first.now.from}–${first.now.to}`, before: `${first.before.from}–${first.before.to}`,
    imputed: rows.some((r) => r.now.imputed || r.before.imputed),
    lead: rows.filter((r) => !r.home).map((r) => `${r.name} (${r.around}) ${r.pop.diff >= 0 ? 'gained' : 'lost'} about ${fmtN(Math.abs(r.pop.diff))} people from 2020 to ${r.pop.year} and permitted about ${fmtN(r.now.avg)} new houses a year in ${r.now.from}–${r.now.to}`).join('. ') + '.',
    rows: rows.map((r) => ({
      name: r.name, around: r.around, home: r.home, from: fmtN(r.pop.from), to: fmtN(r.pop.to), change: pct(r.pop.pct) || '0%',
      before: pace(r.before), now: pace(r.now),
    })),
    chart: {
      ...chartWords('houses-region'), id: 'houses-region',
      label: `Line chart of new single-family houses authorized per year in ${listNames(rows.map((r) => r.name))}, ${first.years[0].year} to ${first.now.to}.`,
      series: rows.map((r) => ({ name: r.short, highlight: r.home,
        points: r.years.map((y) => ({ x: y.year, v: y.units_1, flag: y.reported_1 < y.units_1 ? ('imputed' as const) : undefined })) })),
      source: { name: source('bps').name, url: source('bps').url },
    },
    meta: pop.meta,
    rules: rows.flatMap((r) => GROWTH_NEARBY.rules[r.fips] ?? []),
    projects: GROWTH_NEARBY.projects.map((p) => ({ ...p, statusLabel: STATUS_LABEL[p.status], date: fmtDay(p.date) })),
    note: GROWTH_NEARBY.note, checked: fmtDay(GROWTH_NEARBY.checked),
  };
}

/** Homepage "What gets built here": one tile per county next door, with the age of homes in its focus ZIPs. */
export function builtNearby(base: string) {
  const permits = load('permits')?.compare, census = load('census');
  return counties().filter((c) => !c.home).flatMap((c) => {
    const p = permits?.[c.fips] && housePace(permits[c.fips].years);
    if (!p) return [];
    const ages = edgeZips().filter((z) => z.county.fips === c.fips).flatMap((z) => {
      const s = census?.geos[`zcta-${z.zip}`] && newerShare(census.geos[`zcta-${z.zip}`]);
      return s ? [`about ${fmtN(s.newer)} of ${fmtN(s.total)} homes (± ${fmtN(s.moe)}) near ${z.place}`] : [];
    });
    return [{
      figure: `${fmtN(p.avg)} a year`, label: `new houses in ${c.name}, home to ${c.around}, ${p.from} to ${p.to}`,
      detail: `Census permits, whole county.${ages.length ? ` Built in 2000 or later: ${listNames(ages)} (Census ACS).` : ''}`,
      href: `${base}growth/#region-h`, link: `Growth near ${c.around}`,
    }];
  });
}
