// The market page: county home value series, room to build west of town, the metro, tax and broadband comparisons
// and Census estimates.
import { countyTrendOverlays } from '../figures/home-value-trend';
import { load } from '../data';
import { COMPARE } from '../data/manual';
import { broadbandRows } from '../figures/broadband';
import { compareRows } from '../figures/compare';
import { homeValue, monthYear } from '../figures/format';
import { metroRows, taxRows } from '../figures/invest';
import { roomToBuild } from './land';

const FOCUS = '51-113';
const more = (d: number) => (d >= 0 ? `${homeValue(d)} more` : `${homeValue(-d)} less`);

export function marketData(base = '/') {
  const market = load('market_county');
  const metro = load('market_metro');
  const series = market?.series[FOCUS] ?? null;
  const value = series?.trailing?.latest_value;
  return {
    market, series, overlays: countyTrendOverlays(market, FOCUS), census: load('census'), land: roomToBuild(base),
    broadband: broadbandRows(load('broadband')), broadbandMeta: load('broadband')?.meta ?? null,
    month: monthYear(series?.trailing?.latest_month),
    metros: value && metro ? {
      county: homeValue(value),
      rows: metroRows(metro, value).map((m) => ({ name: m.name, value: homeValue(m.value), diff: more(m.diff) })),
      attribution: metro.meta.attribution ?? '',
    } : null,
    tax: {
      year: COMPARE.tax.year, source: COMPARE.tax.source,
      rows: taxRows(COMPARE.tax.rates, compareRows(market)).map((t) => ({
        name: t.name, focus: t.k === FOCUS, rate: `$${t.rate.toFixed(3)}`, value: homeValue(t.value), bill: homeValue(t.bill),
      })),
    },
  };
}
