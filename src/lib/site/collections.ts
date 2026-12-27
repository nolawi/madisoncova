// Typed access to the content collections for pages. Library code stays free of `astro:content` so unit tests can
// import it; pages call these helpers instead.
import { getCollection, getEntry } from 'astro:content';
import { z } from 'astro/zod';
import { readYaml } from '../data/files';
import { fill, introParts, type Values } from './page-words';
import type { Place } from './places';

/** Every place and land-use case, validated by src/content.config.ts, sorted by id. */
export async function getPlaces(): Promise<Place[]> {
  return (await getCollection('places')).map((e) => e.data as Place).sort((a, b) => a.id.localeCompare(b.id));
}

/** A page's words from src/content/pages, with the figures it passes filled in (id = its path without .md, e.g. 'history/foothills'; an index.md is its folder, e.g. 'history'). */
export async function getPage(id: string, values: Values = {}) {
  const entry = await getEntry('pages', id);
  if (!entry) throw new Error(`src/content/pages/${id}.md is missing`);
  const { title, description, heading, intro } = entry.data;
  const text = (s: string, v = values) => {
    const filled = fill(s, v);
    if (filled === null) throw new Error(`src/content/pages/${id}.md: a figure in "${s}" is empty`);
    return filled;
  };
  const data = { ...entry.data, title: text(title), description: text(description), heading: text(heading) };
  const parts = (sentences: string[], v: Values) => introParts(sentences, v, import.meta.env.BASE_URL);
  /** The words of one part of the page, with the page's figures and `more` filled in. An unknown id fails the build. */
  const section = (key: string, more: Values = {}) => {
    const s = entry.data.sections[key];
    if (!s) throw new Error(`src/content/pages/${id}.md: no section "${key}"`);
    const v = { ...values, ...more };
    return { heading: s.heading === undefined ? '' : text(s.heading, v), text: parts(s.text, v), note: parts(s.note, v),
      items: s.items.map((i) => parts([i].flat(), v)).filter((i) => i.length) };
  };
  return { entry, data, section, intro: parts(intro, values),
    related: entry.data.related.map((r) => [r.path, r.label] as [string, string]) };
}

/** What a component needs to read its words from the page it is on. */
export type PageSection = Awaited<ReturnType<typeof getPage>>['section'];

/** Written pages in a folder (e.g. 'history/'), excluding its index, in `order`. */
export async function getPagesIn(folder: string) {
  return (await getCollection('pages', (e) => e.id.startsWith(folder) && e.id !== folder.replace(/\/$/, '')))
    .sort((a, b) => a.data.order - b.data.order || a.id.localeCompare(b.id));
}

/** Facts from src/content/facts.yaml, in file order, resolved against the places they cite. */
export async function getFacts(places?: Place[]) {
  const { resolveFacts } = await import('./facts');
  // The collection store sorts by id; keep the order the facts are written in.
  const order = readYaml('src/content/facts.yaml', z.array(z.object({ id: z.string() }).loose())).map((f) => f.id);
  const entries = (await getCollection('facts')).map((e) => e.data).sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  return resolveFacts(entries, places ?? await getPlaces());
}
