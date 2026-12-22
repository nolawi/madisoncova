import { describe, expect, it } from 'vitest';
import { featuredPlaces, growthTracker, latestSale, olderThanMonths, lastAgenda, hubFacts, FEATURED_PLACES } from '../src/lib/figures/hub';
import { allPlaces } from '../src/lib/site/places';

const dev = (id: string, status: string, steps: [string, string][], scope?: 'countywide') => ({
  id, name: id, type: 'development', access: 'public', location: { precision: 'withheld' }, summary: '', collections: [], sources: [], status: 'verified',
  development: { status, kind: 'x', last_checked: '2026-11-29', scope, timeline: steps.map(([date, event]) => ({ date, event })) },
}) as any;

describe('homepage hub', () => {
  it('puts upcoming steps first, soonest first, then the most recent', () => {
    const r = growthTracker([
      dev('a', 'proposed', [['2026-10-01', 'filed']]),
      dev('b', 'proposed', [['2026-11-01', 'filed'], ['2026-12-10', 'hearing']]),
      dev('c', 'under-review', [['2026-12-01', 'review']]),
      dev('d', 'approved', [['2026-11-20', 'approved']]),
      dev('e', 'denied', [['2026-12-02', 'appeal']]),
      dev('f', 'adopted', [['2026-12-03', 'x']], 'countywide'),
    ], '2026-11-29', 4);
    expect(r.map((x) => [x.place.id, x.upcoming])).toEqual([['c', true], ['b', true], ['d', false], ['a', false]]);
  });
  it('finds the latest sale and agenda', () => {
    expect(latestSale([{ id: '1', date: '2024-01-02' }, { id: '2', date: null }, { id: '3', date: '2024-05-01' }])?.id).toBe('3');
    expect(lastAgenda({ seen: { a: { date: '2026-11-03' }, b: { date: '2026-12-01' } } })).toBe('2026-12-01');
    expect(lastAgenda(null)).toBeNull();
  });
  it('flags dates older than six months', () => {
    expect(olderThanMonths('2024-12-27', '2026-12-14')).toBe(true);
    expect(olderThanMonths('2026-06-14', '2026-12-14')).toBe(false);
    expect(olderThanMonths('2026-06-13', '2026-12-14')).toBe(true);
  });
  it('every featured place exists in places.json', () => {
    expect(featuredPlaces(allPlaces()).map((p) => p.id)).toEqual(FEATURED_PLACES);
  });
});

describe('homepage facts', () => {
  it('builds facts from data and skips missing data', () => {
    const f = hubFacts({ decennial: { counts: { '2010': { P1_001: 100 }, '2020': { P1_001: 110 } } }, permits: { years: [{ year: 2000, units_total: 5 }, { year: 2001, units_total: 7 }] }, places: [], communities: 3 });
    expect(f.map((x) => x.text)).toEqual([
      '110 people lived in the county at the 2020 Census, up 10% from 2010.',
      '12 new homes were authorized by building permits from 2000 to 2001.',
      'The county has 3 named communities in the federal place-name register.',
    ]);
    expect(hubFacts({ places: [] })).toEqual([]);
  });
  it('links the population count to a Census page, not the Black population history (#159)', () => {
    const decennial = { counts: { '2010': { P1_001: 100 }, '2020': { P1_001: 110 } } };
    const [pop] = hubFacts({ decennial, census: { url: 'https://www.census.gov/quickfacts/x', label: 'Census QuickFacts' } });
    expect(pop).toMatchObject({ href: 'https://www.census.gov/quickfacts/x', link: 'Census QuickFacts' });
    expect(hubFacts({ decennial })[0].href).not.toMatch(/black-population/);
  });
  it('links every fact to a shipped page', () => {
    for (const f of hubFacts({ places: allPlaces(), communities: 1, decennial: { counts: { '2010': { P1_001: 1 }, '2020': { P1_001: 2 } } }, permits: { years: [{ year: 2000, units_total: 1 }] } })) {
      expect(f.href).toMatch(/^(history|places|map|permits)\/|^https:\/\//);
      expect(f.href).not.toMatch(/black-population/);
    }
  });
});
