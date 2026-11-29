// Typed access to the content collections for pages. Library code stays free of `astro:content` so unit tests can
// import it; pages call these helpers instead.
import { getCollection, getEntry } from 'astro:content';
import type { Place } from './places';

/** Every place and land-use case, validated by src/content.config.ts, sorted by id. */
export async function getPlaces(): Promise<Place[]> {
  return (await getCollection('places')).map((e) => e.data as Place).sort((a, b) => a.id.localeCompare(b.id));
}

/** A written page from src/content/pages (id = its path without .md, e.g. 'history/landmarks'; an index.md is its folder, e.g. 'history'). */
export async function getPage(id: string) {
  const entry = await getEntry('pages', id);
  if (!entry) throw new Error(`src/content/pages/${id}.md is missing`);
  return { entry, data: entry.data, related: entry.data.related.map((r) => [r.path, r.label] as [string, string]) };
}

/** Written pages in a folder (e.g. 'history/'), excluding its index, in `order`. */
export async function getPagesIn(folder: string) {
  return (await getCollection('pages', (e) => e.id.startsWith(folder) && e.id !== folder.replace(/\/$/, '')))
    .sort((a, b) => a.data.order - b.data.order || a.id.localeCompare(b.id));
}

/** Facts from src/content/facts.yaml, in file order, resolved against the places they cite. */
export async function getFacts(places?: Place[]) {
  const { resolveFacts } = await import('./facts');
  // The collection store sorts by id; keep the order the facts are written in.
  const { parse } = await import('yaml');
  const { readFileSync } = await import('node:fs');
  const order: string[] = (parse(readFileSync('src/content/facts.yaml', 'utf8')) as { id: string }[]).map((f) => f.id);
  const entries = (await getCollection('facts')).map((e) => e.data).sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  return resolveFacts(entries, places ?? await getPlaces());
}
