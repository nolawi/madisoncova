// Page loaders (src/lib/pages): every figure a page shows is computed here, so these tests cover them against the
// committed data snapshots. They check the figures agree with the data, not fixed values, so a data refresh passes.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { load } from '../src/lib/data';
import { westFigures } from '../src/lib/figures/areas';
import { usdRound } from '../src/lib/figures/format';
import { totals } from '../src/lib/figures/sales';
import { homeData } from '../src/lib/pages/home';
import { blackPopulationData, constructionData, historyByCounty } from '../src/lib/pages/history';
import { marketData } from '../src/lib/pages/market';
import { growthCaseData, growthData, mapData, placesPageData } from '../src/lib/pages/places';
import { salesData, salesMapData } from '../src/lib/pages/sales';
import { zipData, zipPaths } from '../src/lib/pages/zip';
import { resolveFacts, type FactEntry } from '../src/lib/site/facts';
import { allPlaces } from '../src/lib/site/places';
import { parse } from 'yaml';

const places = allPlaces();
const facts = resolveFacts(parse(fs.readFileSync('src/content/facts.yaml', 'utf8')) as FactEntry[], places);
const base = '/', origin = 'https://example.test/', site = new URL(origin);
const sales = load('sales')!;

describe('homepage', () => {
  const d = homeData({ places, facts, base, origin, today: '2026-11-29' });
  it('builds every pitch tile from the data, each with a link, focus area first', () => {
    expect(d.pitch.tiles.length).toBeGreaterThan(0);
    for (const t of d.pitch.tiles) expect(t.href.startsWith(base)).toBe(true);
    const areas = load('areas')!;
    const w = westFigures(areas, sales.transactions)!;
    expect(d.pitch.tiles[0].figure).toBe(`${w.acres.toLocaleString('en-US')} acres`);
    expect(d.pitch.tiles[1].figure).toMatch(/^\d+%$/);
    expect(d.pitch.tiles[1].href).toBe(`${base}#land-h`);
    expect(d.pitch.tiles[1].detail).toMatch(/tracts hold [\d,]+ acres: room for estates and farms\. The county verified only \d+ sales? that size there/);
    // Price per acre never leads (#154): after the county comparisons, sample size and buildings beside it.
    expect(d.pitch.tiles[7].figure).toBe(usdRound(w.perAcre!.west));
    expect(d.pitch.tiles[7].label).toBe(`per acre, 25+ acre tracts toward the Blue Ridge (${w.perAcre!.westN} sales)`);
    expect(d.pitch.tiles[7].detail).toMatch(/Median price, buildings included/);
    expect(d.pitch.tiles[2].figure).toMatch(/^\$\d{3},\d00$/);
    expect(d.pitch.tiles[2].spark?.points.length).toBeGreaterThan(10);
    expect(d.pitch.tiles[2].detail).toMatch(/^\d+% (above|below) the Virginia average\. House only/);
    expect(d.pitch.tiles[6].figure).toMatch(/^\$0\.\d\d$/);
    expect(d.pitch.tiles[8].figure).toMatch(/^about \d+ minutes$/);
  });
  it('lists the communities west of town, each linking to the map', () => {
    const names = d.pitch.westCommunities.map((c) => c.name);
    expect(names).toEqual(expect.arrayContaining(['Ruth', 'Criglersville', 'Syria']));
    expect(names).not.toContain('Madison');
    for (const c of d.pitch.westCommunities) { expect(c.href).toMatch(/map\/\?community=/); expect(c.minutes).toBeGreaterThan(0); }
  });
  it('fills the latest strip, sales block and facts', () => {
    // The county list ends in 2024 (#153): the sale is labeled, explained and goes after the current home value.
    const kickers = d.latest.map((l) => l.kicker);
    expect(kickers).toContain('Latest county-verified sale');
    expect(kickers.indexOf('Latest county-verified sale')).toBeGreaterThan(kickers.indexOf('Typical home value'));
    expect(d.latest.find((l) => l.kicker === 'Latest county-verified sale')?.rest).toMatch(/has not posted a newer list/);
    expect(d.sold?.count).toBe(sales.transactions.length);
    expect(d.facts.length).toBeGreaterThanOrEqual(3);
    expect(d.hubList.itemListElement.length).toBeGreaterThan(5);
    expect(d.map.legend.reduce((s, l) => s + l.n, 0)).toBe(d.map.geo.features.length);
    // Land for sale is the first map layer, one dot per lot.
    expect(d.map.legend[0]).toMatchObject({ id: 'land', n: d.land!.forSale.listings.length });
  });
});

describe('regional drive times', () => {
  it('shows estimates from both origins for the required cities and all four park entrances', () => {
    const regional = zipData('22727').regional!;
    expect(regional.origins).toEqual(['Town of Madison', 'Criglersville']);
    expect(regional.routes.filter((row) => !row.park).map((row) => row.name)).toEqual(
      expect.arrayContaining(['Charlottesville', 'Culpeper', 'Richmond', 'Washington, DC']),
    );
    expect(regional.routes.filter((row) => row.park)).toHaveLength(4);
    for (const route of regional.routes) {
      expect(route.estimates).toHaveLength(2);
      expect(route.estimates.every((estimate) => /^about [1-9]\d* minutes$/.test(estimate))).toBe(true);
    }
  });
});

describe('typical home value (#158)', () => {
  it('shows one rounded value on the homepage and the market page', () => {
    const v = load('market_county')!.series['51-113']!.trailing!.latest_value;
    const want = usdRound(v);
    const home = homeData({ places, facts, base, origin, today: '2026-11-29' });
    expect(home.latest.find((l) => l.kicker === 'Typical home value')?.link).toBe(want);
    expect(home.pitch.tiles.find((t) => t.label === 'typical home value')?.figure).toBe(want);
    expect(marketData().metros?.county).toBe(want);
  });
});

describe('sales page', () => {
  const d = salesData(base);
  it('lists every sale with totals that match', () => {
    expect(d.rows).toHaveLength(sales.transactions.length);
    expect(d.totals.count).toBe(totals(sales.transactions).count);
    expect(d.description).toContain(`${d.totals.count} verified sales`);
    expect(d.rows[0].parcels[0].href).toMatch(/^\/parcels\/\?q=/);
  });
  it('shows the highest sales as cards linking to Zillow, marking $4M and up', () => {
    expect(d.top.cards).toHaveLength(5);
    expect(d.top.cards[0]).toMatchObject({ price: '$5,700,000', marked: true });
    expect(d.top.cards.filter((c) => c.marked)).toHaveLength(1);
    expect(d.top.highlight).toBe('$4M');
    for (const c of d.top.cards) expect(c.zillow.href).toMatch(/^https:\/\/www\.zillow\.com\//);
  });
  it('maps only sold parcels, tagged with their sale', () => {
    const m = salesMapData();
    expect(m.geo).not.toBeNull();
    for (const f of m.geo!.features) expect(f.properties.tx).toBeTruthy();
  });
});

describe('market and ZIP pages', () => {
  it('compares metros and tax rates', () => {
    const d = marketData();
    expect(d.broadband?.rows.find((r) => r.focus)).toBeTruthy();
    expect(d.metros?.rows.length).toBeGreaterThan(0);
    expect(d.tax.rows.filter((r) => r.focus)).toHaveLength(1);
    expect(d.month).toMatch(/^[A-Z][a-z]+ \d{4}$/);
  });
  it('builds one page per ZIP', () => {
    expect(zipPaths().map((p) => p.params.zip)).toContain('22727');
    expect(zipData('22727').popShare?.pct).toBeGreaterThan(0);
    expect(zipData('22727').byArea?.zip.count).toBeGreaterThan(0);
    const m = zipData('22727').minutes!;
    expect(m.bands.reduce((n, b) => n + b.acres, 0)).toBe(m.total);
    for (const c of m.communities) expect(c.slug).toMatch(/^[a-z0-9-]+$/);
  });
});

describe('history pages', () => {
  it('puts every fact under its county, Madison first', () => {
    const c = historyByCounty(facts);
    expect(c[0].name).toBe('Madison County');
    expect(c.map((x) => x.name).sort()).toEqual(['Greene County', 'Madison County', 'Rappahannock County']);
    expect(c.reduce((n, x) => n + x.facts.length, 0)).toBe(facts.length);
  });
  it('summarizes building permits', () => {
    const d = constructionData()!;
    const years = load('permits')!.years;
    expect(d.total).toBe(years.reduce((s, y) => s + y.units_total, 0).toLocaleString('en-US'));
    expect(d.chart.points).toHaveLength(years.length);
    expect(d.real?.lead).toMatch(/building costs/);
    expect(d.compare?.rows.find((r) => r.highlight)?.label).toBe('Madison');
    expect(d.compare?.lead).toMatch(/Virginia average/);
    expect(d.chart.points.filter((p) => p.flag === 'imputed').length).toBe(years.filter((y) => y.imputed).length);
    expect(d.peak.units_total).toBe(Math.max(...years.map((y) => y.units_total)));
  });
  it('states the census counts and survey estimates', () => {
    const d = blackPopulationData();
    expect(d.decennial?.lead).toMatch(/^The census counted [\d,]+ residents/);
    expect(d.acs?.rows.map((r) => r.label)).toEqual(['Madison County', 'ZIP 22727 area (ZCTA)']);
  });
});

describe('place pages', () => {
  it('groups places on the map and the places list', () => {
    const m = mapData(places, base, origin);
    expect(m.groups.reduce((s, g) => s + g.items.length, 0)).toBe(places.length);
    expect(m.schema.itemListElement).toHaveLength(m.communities.length);
    const p = placesPageData(places, base, site);
    expect(p.groups.flatMap((g) => g.items).every((x) => x.url.startsWith('https://'))).toBe(true);
  });
  it('lists growth cases and keeps case descriptions short', () => {
    const g = growthData(places, base, site);
    expect(g.site.length + g.rules.length).toBe(places.filter((p) => p.type === 'development').length);
    for (const p of places.filter((x) => x.type === 'development')) {
      expect(growthCaseData(p, base, site, '2026-11-29').description.length).toBeLessThanOrEqual(159);
    }
  });
});

it('overlays the same neighbor series on the market and ZIP home-value charts', () => {
  const market = marketData();
  const zip = zipData('22727');
  expect(market.overlays.map(({ name }) => name)).toEqual([
    'Albemarle County', 'Culpeper County', 'Greene County', 'Orange County', 'Page County', 'Rappahannock County',
  ]);
  // The ZIP chart also has the ZIPs next door over the county line, first.
  expect(zip.overlays.slice(0, 3).map(({ name }) => name).sort()).toEqual(['ZIP 22740 (near Sperryville)', 'ZIP 22935 (near Dyke)', 'ZIP 22973 (near Stanardsville)']);
  expect(zip.overlays.slice(3).filter(({ name }) => name !== 'Madison County')).toEqual(market.overlays);
  expect(zip.overlays.find(({ name }) => name === 'Madison County')?.points).toEqual(market.series?.points);
});

it('shows the ZIPs next door near Sperryville, Stanardsville and Dyke on the ZIP 22727 page', () => {
  const { nearby } = zipData('22727');
  expect(nearby.map((n) => [n.zip, n.side]).sort()).toEqual([['22740', 'north'], ['22935', 'south'], ['22973', 'south']]);
  for (const n of nearby) {
    expect(n.zcta?.B01003_001?.e).toBeGreaterThan(0);
    expect(n.facts[0]).toMatch(/^Typical home value \$[\d,]+, against \$[\d,]+ in ZIP 22727/);
  }
});

describe('region (#230)', () => {
  it('builds ZIP pages for the home county only, not edge-county ZIPs', async () => {
    const { homeCounty, regionCounties } = await import('../src/lib/data');
    expect(homeCounty().role).toBe('home');
    expect(regionCounties().some((c) => c.role === 'edge' && c.zips.includes('22740'))).toBe(true);
    expect(zipPaths().map((p) => p.params.zip)).toEqual(homeCounty().zips);
  });
});
