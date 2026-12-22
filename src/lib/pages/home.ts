// Everything the homepage shows, put together in one place so the page only renders and tests can check every figure.
// Each larger section has its own loader in ./home/; this file loads the shared data once and adds the small ones.
import { HOME, load } from '../data';
import { driveFigures, nearTownPerAcre } from '../figures/areas';
import { compareRows, EXCLUDED_FROM_COMPARE } from '../figures/compare';
import { fmtDate, fmtDay, fmtN, pct, usd } from '../figures/format';
import { STATUS_LABEL } from '../figures/growth';
import { SCHOOL_ENROLLMENT, WIRED_BROADBAND } from '../figures/home-services';
import { featuredPlaces, growthTracker, hubFacts, lastAgenda } from '../figures/hub';
import { totals } from '../figures/sales';
import type { Fact } from '../site/facts';
import { HOME_SERVICES } from '../site/home-services';
import { placeHref, placePath, TYPE_LABEL, type Place } from '../site/places';
import { HUB_SECTIONS } from '../site/seo';
import { source } from '../site/sources';
import { allowsBlock } from './home/allows';
import { buildBlock } from './home/build';
import { downtownBlock } from './home/downtown';
import { homeLandSales } from './home/land-sales';
import { latestLines, sentence } from './home/latest';
import { mapBlock } from './home/map';
import { pitchBlock } from './home/pitch';
import { populationBlock } from './home/population';
import { landBlock } from './land';
import { topSaleCards } from './sales';

export function homeData(opts: { places: Place[]; facts: Fact[]; base: string; origin: string; today: string }) {
  const { places, base, origin, today } = opts;
  const sales = load('sales');
  const market = load('market_county');
  const madison = market?.series[HOME.marketKey]?.trailing ?? null;
  const rows = compareRows(market, EXCLUDED_FROM_COMPARE);
  const salesSpan = sales ? `${fmtDate(sales.meta.data_from)} to ${fmtDate(sales.meta.data_through)}` : '';
  const areas = load('areas');
  const driveData = load('drive');
  const drive = driveData && areas ? driveFigures(driveData, areas) : null;
  const pitch = pitchBlock({ places, base, salesSpan, sales, areas, drive, madison, rows });

  const tracker = growthTracker(places, today);
  const latest = latestLines({ base, today, tracker, sales, madison });
  const agenda = lastAgenda(load('agenda_watch'));

  // Live figures first, then the first written facts from src/content/facts.yaml (all of them are on /history/, by county).
  const comm = load('communities')?.communities ?? [];
  const facts = [
    ...hubFacts({ decennial: load('decennial'), permits: load('permits'), communities: comm.length, census: { url: source('quickfacts').url, label: 'Census QuickFacts' } }),
    ...opts.facts.slice(0, 3).map((f) => ({ text: f.text, href: f.href ?? 'history/', link: f.link ?? 'More facts' })),
  ];
  const land = landBlock(base);
  const map = mapBlock({ places, base, areas, land, comm });

  const t = sales ? totals(sales.transactions) : null;
  const sold = t ? { count: t.count, median: usd(t.median), span: salesSpan } : null;

  const valueRank = rows.findIndex((r) => r.k === HOME.marketKey) + 1;
  const top10y = !!madison && rows.every((r) => r.k === HOME.marketKey || (r.t.change_10y?.pct ?? -Infinity) < (madison.change_10y?.pct ?? -Infinity));
  const marketBlock = {
    data: market, focus: HOME.marketKey,
    tenYear: madison ? pct(madison.change_10y?.pct) : null,
    rank: rows.length > 1 && valueRank > 0
      ? `Compared with ${rows.length - 1} nearby counties: rank ${valueRank} of ${rows.length} by typical value${top10y ? ', with the biggest 10-year rise among them' : ''}.`
      : null,
  };

  const cases = places.filter((p) => p.type === 'development');
  const growth = {
    cases: cases.length,
    live: cases.filter((p) => ['proposed', 'under-review'].includes(p.development!.status)).length,
    tracker: tracker.map((r) => ({
      name: r.place.name, href: `${base}${placePath(r.place)}`, status: r.place.development!.status,
      statusLabel: STATUS_LABEL[r.place.development!.status], when: r.upcoming ? 'Next' : 'Latest', text: `${fmtDay(r.date)}, ${sentence(r.event)}`,
    })),
  };

  const historic = {
    register: places.filter((p) => p.register?.dhr_id).length,
    featured: featuredPlaces(places).map((p) => ({ name: p.name, href: placeHref(p, base), kind: `${TYPE_LABEL[p.type]}${p.era ? `, ${p.era}` : ''}` })),
  };

  const hubList = {
    '@type': 'ItemList', '@id': origin + '#sections', name: 'Sections of the Madison County, Virginia guide',
    itemListElement: HUB_SECTIONS.map(([p, name], i) => ({ '@type': 'ListItem', position: i + 1, name, url: origin + p })),
  };

  const services = {
    broadband: {
      ...HOME_SERVICES.broadband,
      figure: `${WIRED_BROADBAND.share.toFixed(1)}%`,
      asOf: fmtDay(WIRED_BROADBAND.asOf),
      revision: fmtDay(WIRED_BROADBAND.revision),
      source: source('fccWiredCoverage'),
      map: source('fccBroadbandMap'),
    },
    schools: {
      ...HOME_SERVICES.schools,
      figure: fmtN(SCHOOL_ENROLLMENT),
      asOf: fmtDay(HOME_SERVICES.checked),
      source: source('schoolQuality'),
    },
    asOfLabel: HOME_SERVICES.asOf,
    revisedLabel: HOME_SERVICES.revised,
  };

  const landSales = sales?.transactions.some((sale) => sale.land_use === 'vacant')
    ? homeLandSales(base, sales, areas?.sales, salesSpan)
    : null;
  const acre = areas && sales && driveData ? nearTownPerAcre(areas, sales.transactions, driveData) : null;
  return {
    pitch, map, land, landSales, services, latest, facts, sold, growth, historic, hubList,
    build: buildBlock(places, base),
    allows: allowsBlock(),
    population: populationBlock(),
    downtown: downtownBlock(base, drive?.communities ?? [], acre, salesSpan),
    topSales: topSaleCards(base, 3),
    agenda: agenda ? fmtDay(agenda) : null,
    market: marketBlock,
  };
}
