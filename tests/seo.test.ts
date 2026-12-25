import { describe, expect, it } from 'vitest';
import { crumbsFor, fullTitle, graphFor } from '../src/lib/site/seo';

describe('seo helpers', () => {
  it('builds breadcrumbs from known page paths only', () => {
    expect(crumbsFor('')).toEqual([{ name: 'Home', path: '' }]);
    expect(crumbsFor('history/black-population/').map((c) => c.name)).toEqual(['Home', 'History', 'Black population']);
    expect(crumbsFor('about/data/').map((c) => c.path)).toEqual(['', 'about/data/']);
  });
  it('adds the suffix once', () => {
    expect(fullTitle('Market')).toBe('Market | Madison County, VA Real Estate');
    expect(fullTitle('About Madison County, VA Real Estate')).toBe('About Madison County, VA Real Estate');
    const long = 'x'.repeat(90);
    expect(fullTitle(long)).toBe(long);
  });
  it('emits a breadcrumb list ending at the page URL and no ratings', () => {
    const o = 'https://madisoncova.logcabinscout.com/';
    const g = graphFor({ origin: o, url: o + 'market/', title: 't', description: 'd', crumbs: crumbsFor('market/'), image: o + 'og/default.png' });
    const bl: any = g['@graph'].find((n: any) => n['@type'] === 'BreadcrumbList');
    expect(bl.itemListElement.at(-1).item).toBe(o + 'market/');
    expect(JSON.stringify(g)).not.toMatch(/Rating|Offer/);
  });
});

describe('section images', () => {
  it('maps each section to its own image and falls back to the default', async () => {
    const { imageFor, SECTION_IMAGES, DEFAULT_IMAGE } = await import('../src/lib/site/seo');
    const fs = await import('node:fs');
    expect(imageFor('growth/fishback-road-neighborhood/')[0]).toBe('og/growth.png');
    expect(imageFor('zip/22727/')[0]).toBe('og/zip.png');
    expect(imageFor('')[0]).toBe(DEFAULT_IMAGE);
    expect(imageFor('about/data/')[0]).toBe(DEFAULT_IMAGE);
    for (const [img] of Object.values(SECTION_IMAGES)) expect(fs.existsSync(`public/${img}`)).toBe(true);
  });
});
