import { describe, expect, it } from 'vitest';
import { HOME, load, regionCounties } from '../src/lib/data';
import { hasSource } from '../src/lib/site/sources';

describe('region (pipeline/sources.yaml)', () => {
  it('HOME keys match the published data', () => {
    expect(load('market_county')!.series[HOME.marketKey]?.available).toBe(true);
    expect(load('census')!.geos[HOME.zcta]).toBeDefined();
    expect(load('permits')!.compare![HOME.fips]).toBeDefined();
    expect(load('areas')!.meta.zip).toBe(HOME.zip);
  });
  it('every edge county names offices that are in src/content/sources.yaml', () => {
    for (const c of regionCounties().filter((x) => x.role === 'edge')) {
      expect(c.offices && hasSource(c.offices), `${c.name}: offices ${c.offices}`).toBe(true);
      if (c.health) expect(hasSource(c.health), `${c.name}: health ${c.health}`).toBe(true);
    }
  });
});
