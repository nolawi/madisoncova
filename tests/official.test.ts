import { describe, expect, it } from 'vitest';
import { SECTIONS, sourcesFor } from '../src/lib/site/sections';

describe('official sources', () => {
  const paths = ['', ...SECTIONS.map((s) => s.path)];
  it('every section and the homepage has https sources', () => {
    for (const r of paths) {
      const links = sourcesFor(r);
      expect(links.length, r || 'home').toBeGreaterThan(0);
      for (const l of links) expect(l.url).toMatch(/^https:\/\//);
    }
  });
  it('has no duplicate links within a section', () => {
    for (const r of paths) {
      const links = sourcesFor(r);
      expect(new Set(links.map((l) => l.url)).size, r || 'home').toBe(links.length);
    }
  });
});
