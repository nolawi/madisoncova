// The market page: county home value series, room to build west of town, the metro, tax and broadband comparisons
// and Census estimates.
import { countyTrendOverlays } from '../figures/home-value-trend';
import { HOME, load } from '../data';
import { COMPARE } from '../data/manual';
import { broadbandRows } from '../figures/broadband';
import { soldByMonth } from '../figures/closed-sales';
import { compareRows } from '../figures/compare';
import { homeValue, monthYear } from '../figures/format';
import { metroRows, taxRows } from '../figures/invest';
import { roomToBuild } from './land';
import { marketNearby } from './region';

const more = (d: number) => (d >= 0 ? `${homeValue(d)} more` : `${homeValue(-d)} less`);

export function marketData(base = '/') {
  const market = load('market_county');
  const metro = load('market_metro');
  const series = market?.series[HOME.marketKey] ?? null;
  const value = series?.trailing?.latest_value;
  const sold = soldByMonth(load('closed_sales'), 2);
  return {
    sold: sold?.years.map((y) => `${y.sold} homes in ${y.year}${y.through ? ' so far' : ''}`).join(', ') ?? null,
    nearby: marketNearby(),
    market, focus: HOME.marketKey, series, overlays: countyTrendOverlays(market, HOME.marketKey), census: load('census'), land: roomToBuild(base),
    broadband: broadbandRows(load('broadband')), broadbandMeta: load('broadband')?.meta ?? null,
    month: monthYear(series?.trailing?.latest_month),
    metros: value && metro ? {
      county: homeValue(value),
      rows: metroRows(metro, value).map((m) => ({ name: m.name, value: homeValue(m.value), diff: more(m.diff) })),
    } : null,
    tax: {
      year: COMPARE.tax.year, source: COMPARE.tax.source,
      rows: taxRows(COMPARE.tax.rates, compareRows(market)).map((t) => ({
        name: t.name, focus: t.k === HOME.marketKey, rate: `$${t.rate.toFixed(3)}`, value: homeValue(t.value), bill: homeValue(t.bill),
      })),
    },
  };
}
