import { describe, expect, it } from 'vitest';
import { crumbsFor, fullTitle, graphFor } from '../src/lib/seo';

describe('seo helpers', () => {
  it('builds breadcrumbs from known page paths only', () => {
    expect(crumbsFor('')).toEqual([{ name: 'Home', path: '' }]);
    expect(crumbsFor('history/landmarks/').map((c) => c.name)).toEqual(['Home', 'History', 'Historic sites']);
    expect(crumbsFor('about/data/').map((c) => c.path)).toEqual(['', 'about/data/']);
  });
  it('adds the suffix once', () => {
    expect(fullTitle('Market')).toBe('Market | Log Cabin Scout');
    expect(fullTitle('About Log Cabin Scout')).toBe('About Log Cabin Scout');
  });
  it('emits a breadcrumb list ending at the page URL and no ratings', () => {
    const o = 'https://madisoncova.logcabinscout.com/';
    const g = graphFor({ origin: o, url: o + 'market/', title: 't', description: 'd', crumbs: crumbsFor('market/'), image: o + 'og/default.png' });
    const bl: any = g['@graph'].find((n: any) => n['@type'] === 'BreadcrumbList');
    expect(bl.itemListElement.at(-1).item).toBe(o + 'market/');
    expect(JSON.stringify(g)).not.toMatch(/Rating|Offer/);
  });
});
