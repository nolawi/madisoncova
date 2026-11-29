import { describe, expect, it } from 'vitest';
import { OFFICIAL, officialFor } from '../src/lib/official';
import { READY } from '../src/lib/routes';

describe('official sources', () => {
  it('every shipped section and the homepage has https sources', () => {
    for (const r of ['', ...READY]) {
      const links = officialFor(r);
      expect(links.length, r || 'home').toBeGreaterThan(0);
      for (const l of links) expect(l.url).toMatch(/^https:\/\//);
    }
  });
  it('has no duplicate links within a section', () => {
    for (const [k, links] of Object.entries(OFFICIAL)) expect(new Set(links.map((l) => l.url)).size, k).toBe(links.length);
  });
});
