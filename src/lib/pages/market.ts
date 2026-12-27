// The market page: county home value series, the metro, tax and broadband comparisons and Census estimates.
import { countyTrendOverlays } from '../figures/home-value-trend';
import { HOME, load } from '../data';
import { COMPARE } from '../data/manual';
import { broadbandRows } from '../figures/broadband';
import { soldByMonth } from '../figures/closed-sales';
import { compareRows } from '../figures/compare';
import { fmtDay, homeValue, monthYear } from '../figures/format';
import { homeTax, metroRows, taxRows } from '../figures/invest';
import { chartWords } from '../site/captions';
import { landTaxes } from './land';
import { marketNearby } from './region';

const more = (d: number) => (d >= 0 ? `${homeValue(d)} more` : `${homeValue(-d)} less`);

export function marketData() {
  const market = load('market_county');
  const metro = load('market_metro');
  const series = market?.series[HOME.marketKey] ?? null;
  const value = series?.trailing?.latest_value;
  const sold = soldByMonth(load('closed_sales'), 2);
  return {
    sold: sold?.years.map((y) => `${y.sold} homes in ${y.year}${y.through ? ' so far' : ''}`).join(', ') ?? null,
    nearby: marketNearby(),
    market, focus: HOME.marketKey, series, overlays: countyTrendOverlays(market, HOME.marketKey), census: load('census'),
    broadband: broadbandRows(load('broadband')), broadbandMeta: load('broadband')?.meta ?? null,
    month: monthYear(series?.trailing?.latest_month),
    metros: value && metro ? {
      county: homeValue(value),
      rows: metroRows(metro, value).map((m) => ({ name: m.name, value: homeValue(m.value), diff: more(m.diff) })),
    } : null,
    tax: taxBlock(market),
  };
}

/** Real estate tax: this year's Madison rate, the counties' rates in the state's latest table, and how land is taxed. */
function taxBlock(market: ReturnType<typeof load<'market_county'>>) {
  const { tax, home_tax } = COMPARE;
  const rows = taxRows(tax.rates, compareRows(market));
  const { now, before } = homeTax(home_tax);
  const rate = (v: number) => `$${v.toFixed(2)}`;
  return {
    year: tax.year, home: home_tax.source, checked: fmtDay(home_tax.checked), land: landTaxes(),
    lead: `Madison County's rate for ${now.year} is ${rate(now.rate)} per $100 of assessed value, ${now.rate >= before.rate ? 'up' : 'down'} from ${rate(before.rate)} in ${before.year}.${home_tax.note ? ` ${home_tax.note}` : ''}`,
    chart: {
      id: 'tax-rates', label: `Real estate tax rate per $100 by county, ${tax.year}`, ...chartWords('tax-rates', { year: tax.year }), source: tax.source,
      rows: rows.map((t) => ({ label: t.name.replace(' County', ''), v: t.rate, highlight: t.k === HOME.marketKey })),
    },
    rows: rows.map((t) => ({ name: t.name, focus: t.k === HOME.marketKey, rate: `$${t.rate.toFixed(3)}`, value: homeValue(t.value), bill: homeValue(t.bill) })),
  };
}
