// The market page: county home value series, room to build west of town, the metro, tax and broadband comparisons
// and Census estimates.
import { load } from '../data';
import { COMPARE } from '../data/manual';
import { broadbandRows } from '../figures/broadband';
import { compareRows } from '../figures/compare';
import { monthYear, usd } from '../figures/format';
import { metroRows, taxRows } from '../figures/invest';
import { roomToBuild } from './land';

const FOCUS = '51-113';
const more = (d: number) => (d >= 0 ? `${usd(d)} more` : `${usd(-d)} less`);

export function marketData(base = '/') {
  const market = load('market_county');
  const metro = load('market_metro');
  const series = market?.series[FOCUS] ?? null;
  const value = series?.trailing?.latest_value;
  return {
    market, series, census: load('census'), land: roomToBuild(base),
    broadband: broadbandRows(load('broadband')), broadbandMeta: load('broadband')?.meta ?? null,
    month: monthYear(series?.trailing?.latest_month),
    metros: value && metro ? {
      county: usd(value),
      rows: metroRows(metro, value).map((m) => ({ name: m.name, value: usd(m.value), diff: more(m.diff) })),
      attribution: metro.meta.attribution ?? '',
    } : null,
    tax: {
      year: COMPARE.tax.year, source: COMPARE.tax.source,
      rows: taxRows(COMPARE.tax.rates, compareRows(market)).map((t) => ({
        name: t.name, focus: t.k === FOCUS, rate: `$${t.rate.toFixed(3)}`, value: t.value ? usd(t.value) : '—', bill: t.bill ? usd(t.bill) : '—',
      })),
    },
  };
}
