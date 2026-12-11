import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { parseRegistry, REGISTRY, SECTIONS, sectionFor, sourcesFor, TEST_PAGES } from '../src/lib/site/sections';

const base = fs.readFileSync('src/content/sections.yaml', 'utf8');

describe('section registry', () => {
  it('loads every section with a page file behind it', () => {
    for (const s of SECTIONS) {
      const dir = `src/pages/${s.path}`;
      const ok = fs.existsSync(`${dir}index.astro`) || fs.existsSync(`src/pages/${s.path.replace(/\/$/, '')}.astro`)
        || fs.readdirSync(`src/pages/${s.path.split('/')[0]}`).some((f) => f.startsWith('['));
      expect(ok, s.path).toBe(true);
    }
  });
  it('every section image has a rendered file', () => {
    for (const s of SECTIONS.filter((x) => x.image)) expect(fs.existsSync(`public/og/${s.key}.png`), s.key).toBe(true);
  });
  it('finds the section for nested paths', () => {
    expect(sectionFor('growth/fishback-road-neighborhood/')?.key).toBe('growth');
    expect(sectionFor('history/landmarks/')?.key).toBe('history');
    expect(sectionFor('zip/22727/')?.key).toBe('zip');
    expect(sectionFor('')).toBeUndefined();
    expect(sourcesFor('').length).toBe(REGISTRY.home.official.length);
  });
  it('rejects unknown sources, bad paths and menu entries', () => {
    expect(() => parseRegistry(base.replace('official: [salesData,', 'official: [nope,'))).toThrow(/unknown source nope/);
    expect(() => parseRegistry(base.replace('- path: sales/', '- path: /sales'))).toThrow(/path/);
    expect(() => parseRegistry(base.replace('menu: [sales/,', 'menu: [wineries/, sales/,'))).toThrow(/wineries\/ is not a section/);
  });
  it('keeps Data & sources out of the header menu but still a section (#135)', () => {
    expect(REGISTRY.menu).not.toContain('about/data/');
    expect(SECTIONS.some((s) => s.path === 'about/data/')).toBe(true);
  });
  it('rejects missing, duplicate and unknown homepage blocks and keeps the map near the top', () => {
    expect(() => parseRegistry(base.replace('map, pitch, land,', 'map, pitch,'))).toThrow(/exactly once/);
    expect(() => parseRegistry(base.replace('map, pitch, land,', 'map, pitch, map,'))).toThrow(/exactly once/);
    expect(() => parseRegistry(base.replace('map, pitch, land,', 'map, pitch, unknown,'))).toThrow(/home.order/);
    expect(() => parseRegistry(base.replace('map, pitch, land,', 'pitch, land, map,'))).toThrow(/first two/);
  });
  it('lists test pages that start with a slash', () => {
    expect(TEST_PAGES[0]).toBe('/');
    for (const p of TEST_PAGES) expect(p.startsWith('/')).toBe(true);
  });
});
