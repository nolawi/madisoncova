// Page words live in src/content/pages (#279): figures and links in them, and no words typed into the page files.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { fill, introParts } from '../src/lib/site/page-words';
import { isSection, REGISTRY } from '../src/lib/site/sections';

const files = (dir: string, ext: string) => (fs.readdirSync(dir, { recursive: true }) as string[]).filter((f) => f.endsWith(ext)).map((f) => path.join(dir, f));

describe('figures and links in page words', () => {
  it('fills figures by name, keeps zero, and reports an unknown name', () => {
    expect(fill('{n} sales in {year}', { n: 0, year: '2026' })).toBe('0 sales in 2026');
    expect(fill('{n} sales', { n: null })).toBeNull();
    expect(() => fill('{sales} sales', { n: 1 })).toThrow('Unknown figure {sales}');
  });
  it('turns links and code into parts, and leaves out a sentence with an empty figure', () => {
    expect(introParts(['Try `21-75A`.', 'Up {n} homes.', 'See the [map](map/) or [below](#x).'], { n: undefined }, '/va/')).toEqual([
      { text: 'Try ' }, { text: '21-75A', code: true }, { text: '. See the ' }, { text: 'map', href: '/va/map/' }, { text: ' or ' }, { text: 'below', href: '#x' }, { text: '.' },
    ]);
  });
});

describe('page files hold no page words', () => {
  // The homepage reads src/content/pitch.yaml; [slug] pages are written from their own record.
  const pages = files('src/pages', '.astro').filter((f) => !f.endsWith('[slug].astro'));
  it.each(pages)('%s', (f) => {
    const text = fs.readFileSync(f, 'utf8');
    const base = text.slice(text.indexOf('<Base'), text.indexOf('</h1>'));
    expect(base, 'put the title, description, heading and related links in src/content/pages/ (docs/CONTENT.md)')
      .not.toMatch(/ (title|description)=["{]["`']?[A-Z]|related=\{\[|<h1>[^{]/);
  });
  it('related links all go to a section or a page with a label', () => {
    for (const f of files('src/content/pages', '.md')) {
      const { related = [] } = parse(fs.readFileSync(f, 'utf8').split(/^---$/m)[1]) as { related?: { path: string }[] };
      for (const { path: p } of related) expect(isSection(p) || p in REGISTRY.pages, `${f}: ${p}`).toBe(true);
    }
  });
});
