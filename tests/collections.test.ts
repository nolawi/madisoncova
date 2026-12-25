// The content collections (issue #117): the schemas in src/content.config.ts reject bad entries, and the
// helpers in src/lib/site/collections.ts sort and look up what Astro hands them. `astro:content` only exists
// inside an Astro build, so it is replaced here by a small fake store.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const store: Record<string, { id: string; data: Record<string, unknown> }[]> = {};
vi.mock('astro:content', () => ({
  defineCollection: (c: unknown) => c,
  getCollection: async (name: string, filter?: (e: { id: string }) => boolean) => (store[name] ?? []).filter((e) => !filter || filter(e)),
  getEntry: async (name: string, id: string) => (store[name] ?? []).find((e) => e.id === id),
}));
vi.mock('astro/loaders', () => ({ file: () => ({}), glob: () => ({}) }));

const { collections } = await import('../src/content.config');
const { getFacts, getPage, getPagesIn, getPlaces } = await import('../src/lib/site/collections');
type Schema = { safeParse: (v: unknown) => { success: boolean; error?: { issues: { message: string; path: PropertyKey[] }[] } } };
const schema = (name: keyof typeof collections) => (collections[name] as unknown as { schema: Schema }).schema;
const problems = (name: keyof typeof collections, v: unknown) => schema(name).safeParse(v).error?.issues.map((i) => `${i.path.join('.')} ${i.message}`) ?? [];

const SRC = { title: 'County page', url: 'https://example.gov/x', accessed: '2026-11-29', reuse: 'link only' };
const PLACE = { id: 'mcva-old-mill', name: 'Old mill', type: 'mill', access: 'private', location: { precision: 'community', community: 'Etlan' }, summary: 'A mill.', collections: [], sources: [SRC], status: 'verified' };
const PAGE = { title: 'History of Madison County, Virginia', description: 'x'.repeat(80), heading: 'History', intro: [] as string[] };
const FACT = { id: 'courthouse', text: 'The courthouse was finished in 1830 and still serves the county today, in town.', place: 'mcva-courthouse' };

describe('collection schemas', () => {
  it('accept a good place, page and fact', () => {
    expect(problems('places', PLACE)).toEqual([]);
    expect(problems('pages', PAGE)).toEqual([]);
    expect(problems('facts', FACT)).toEqual([]);
  });
  it('reject a bad place', () => {
    expect(problems('places', { ...PLACE, id: 'old-mill' })[0]).toMatch(/^id /);
    expect(problems('places', { ...PLACE, type: 'castle' })[0]).toMatch(/^type /);
    expect(problems('places', { ...PLACE, sources: [] })[0]).toMatch(/^sources /);
    expect(problems('places', { ...PLACE, sources: [{ ...SRC, url: 'http://example.gov' }] })[0]).toMatch(/https URL/);
    expect(problems('places', { ...PLACE, type: 'development' })).toEqual([' developments need a development block']);
    const dev = { status: 'proposed', kind: 'solar', last_checked: '11/29/2026' };
    expect(problems('places', { ...PLACE, type: 'development', development: dev })[0]).toMatch(/YYYY-MM-DD/);
  });
  it('reject a page with a short description or a bad related path', () => {
    expect(problems('pages', { ...PAGE, description: 'short' })[0]).toMatch(/^description /);
    expect(problems('pages', { ...PAGE, related: [{ path: '/history', label: 'x' }] })[0]).toMatch(/^related\.0\.path /);
  });
  it('reject a fact that cites both or neither of place and source, or has extra fields', () => {
    const both = { ...FACT, source: { name: 'County', url: 'https://example.gov' } };
    expect(problems('facts', both)).toContain(' cite exactly one of place or source');
    expect(problems('facts', { id: FACT.id, text: FACT.text })).toContain(' cite exactly one of place or source');
    expect(problems('facts', { ...FACT, extra: 1 }).length).toBeGreaterThan(0);
  });
});

describe('collection helpers', () => {
  beforeEach(() => {
    store.places = [{ id: 'b', data: { ...PLACE, id: 'mcva-b' } }, { id: 'a', data: { ...PLACE, id: 'mcva-a' } }];
    store.pages = [
      { id: 'history', data: { ...PAGE, order: 1, related: [{ path: 'map/', label: 'Map' }] } },
      { id: 'history/z', data: { ...PAGE, order: 2, related: [] } },
      { id: 'history/b', data: { ...PAGE, order: 1, related: [] } },
      { id: 'history/a', data: { ...PAGE, order: 1, related: [] } },
      { id: 'market', data: { ...PAGE, order: 0, related: [] } },
    ];
  });
  it('returns places sorted by id', async () => {
    expect((await getPlaces()).map((p) => p.id)).toEqual(['mcva-a', 'mcva-b']);
  });
  it('returns a page with its related links, and names the missing file', async () => {
    expect((await getPage('history')).related).toEqual([['map/', 'Map']]);
    await expect(getPage('nope')).rejects.toThrow('src/content/pages/nope.md is missing');
  });
  it('fills figures into the title, description and introduction', async () => {
    store.pages.push({ id: 'places', data: { ...PAGE, title: '{n} historic places', intro: ['There are {n}.'], related: [] } });
    const page = await getPage('places', { n: 40 });
    expect(page.data.title).toBe('40 historic places');
    expect(page.intro).toEqual([{ text: 'There are 40.' }]);
    await expect(getPage('places', { n: null })).rejects.toThrow('is empty');
  });
  it('lists the pages in a folder by order then id, without the folder index', async () => {
    expect((await getPagesIn('history/')).map((e) => e.id)).toEqual(['history/a', 'history/b', 'history/z']);
  });
  it('keeps facts in the order src/content/facts.yaml lists them', async () => {
    const fs = await import('node:fs');
    const { parse } = await import('yaml');
    const ids = (parse(fs.readFileSync('src/content/facts.yaml', 'utf8')) as { id: string }[]).map((f) => f.id);
    const { allPlaces } = await import('../src/lib/site/places');
    store.facts = [...ids].sort().map((id) => ({ id, data: { id, text: 'x', source: { name: 'n', url: 'https://example.gov' } } }));
    expect((await getFacts(allPlaces())).map((f) => f.id)).toEqual(ids);
  });
});
