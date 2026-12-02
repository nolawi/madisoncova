// src/lib/figures/communities.ts (issue #117): community rows, the places near each and the main-community pick.
import { describe, expect, it } from 'vitest';
import { communityRows, communitySlug, mainCommunities } from '../src/lib/figures/communities';
import type { Place } from '../src/lib/site/places';

const place = (id: string, type: string, location: object) => ({ id, type, location }) as unknown as Place;
const LIST = [
  { name: 'Madison', lat: 38.3794, lon: -78.2586 },
  { name: 'Etlan', lat: 38.5068, lon: -78.2628 },
  { name: 'Aylor (historical)', lat: 38.45, lon: -78.1 },
  { name: 'Brightwood', lat: 38.42, lon: -78.19 },
];

describe('communities', () => {
  it('makes URL slugs, with former communities marked', () => {
    expect(communitySlug('Graves Mill')).toBe('graves-mill');
    expect(communitySlug('Aylor (historical)')).toBe('aylor-former');
    expect(communitySlug("St. Mary's")).toBe('st-mary-s');
  });
  it('lists communities A to Z and places each nearby place once, at the nearest community', () => {
    const rows = communityRows(LIST, [
      place('near-town', 'church', { lat: 38.38, lon: -78.26 }),
      place('named', 'farm', { community: 'Etlan', lat: 38.38, lon: -78.26 }),
      place('far', 'farm', { lat: 39.5, lon: -77 }),
      place('no-point', 'farm', { precision: 'withheld' }),
      place('dev', 'development', { lat: 38.38, lon: -78.26 }),
    ]);
    expect(rows.map((r) => r.name)).toEqual(['Aylor (historical)', 'Brightwood', 'Etlan', 'Madison']);
    const by = Object.fromEntries(rows.map((r) => [r.name, r.nearby.map((p) => p.id)]));
    expect(by).toEqual({ 'Aylor (historical)': [], Brightwood: [], Etlan: ['named'], Madison: ['near-town'] });
    expect(rows[0]).toMatchObject({ slug: 'aylor-former', former: true });
    expect(rows[3].former).toBe(false);
  });
  it('honors the radius', () => {
    const p = place('two-km', 'church', { lat: 38.3974, lon: -78.2586 }); // about 2 km north of Madison
    expect(communityRows(LIST, [p], 1).find((r) => r.name === 'Madison')!.nearby).toEqual([]);
    expect(communityRows(LIST, [p], 3).find((r) => r.name === 'Madison')!.nearby).toEqual([p]);
  });
  it('picks the main communities in the fixed order, skipping ones not in the data', () => {
    const main = mainCommunities(communityRows(LIST, []));
    expect(main.map((r) => r.name)).toEqual(['Madison', 'Etlan', 'Brightwood']);
  });
});
