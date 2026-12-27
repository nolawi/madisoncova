// Astro content collections. Every record the site renders is validated here at build time, so a typo in the
// data fails `astro check`/`astro build` (and CI) instead of reaching the live site. See docs/CONTENT.md.
import { defineCollection } from 'astro:content';
import { file, glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { regionCounties } from './lib/data';
import { day, https, placeId } from './lib/data/fields';


const source = z.object({ title: z.string().min(1), url: https, accessed: day, reuse: z.string().min(1) });
const location = z.object({
  precision: z.enum(['exact', 'approximate', 'community', 'parcel', 'withheld']),
  lat: z.number().optional(), lon: z.number().optional(), community: z.string().optional(),
  note: z.string().optional(), source: z.string().optional(), tax_map: z.array(z.string()).optional(),
});
const step = z.object({ date: day, event: z.string().min(1), body: z.string().optional(), url: https.optional() });
const development = z.object({
  status: z.enum(['proposed', 'under-review', 'approved', 'denied', 'withdrawn', 'on-hold', 'under-construction', 'built', 'open', 'adopted', 'in-progress', 'study']),
  kind: z.string().min(1), case: z.string().optional(), acres: z.number().optional(), units: z.number().optional(),
  megawatts: z.number().optional(), applicant: z.string().optional(), tax_map: z.array(z.string()).optional(),
  timeline: z.array(step).optional(), last_checked: day, scope: z.enum(['site', 'countywide']).optional(),
});

/** Places and land-use cases: data/manual/places/*.yaml, published to places.json by `python3 -m pipeline.places`. */
const places = defineCollection({
  loader: file('data/published/places.json', { parser: (text) => JSON.parse(text).places }),
  schema: z.object({
    id: placeId,
    name: z.string().min(1),
    type: z.enum(['historic-home', 'farm', 'barn', 'mill', 'church', 'school', 'civic', 'district', 'archaeological', 'landmark',
      'log-structure', 'community', 'park', 'winery', 'vineyard', 'brewery', 'development']),
    era: z.string().optional(),
    access: z.enum(['public', 'private', 'restricted', 'mixed']),
    location,
    summary: z.string().min(1),
    register: z.object({ dhr_id: z.string().optional(), vlr: z.string().optional(), nrhp: z.string().optional(), nrhp_ref: z.string().optional(), nhl: z.boolean().optional() }).optional(),
    tags: z.array(z.string()).optional(),
    collections: z.array(z.string()),
    sources: z.array(source).min(1),
    status: z.enum(['verified', 'needs-check']),
    website: https.optional(),
    links: z.array(z.object({ label: z.string(), href: z.string() })).optional(),
    development: development.optional(),
    history: z.array(z.string()).optional(),
  }).refine((p) => p.type !== 'development' || !!p.development, { message: 'developments need a development block' }),
});

/**
 * Written pages: Markdown files under src/content/pages. Frontmatter holds the title, description, heading and related links;
 * the Markdown body is the page's introduction (or, with `article: true`, the whole article).
 * Data-backed pages (charts, tables) keep their data blocks in .astro and read their words from here.
 */
const length = (s: string) => s.replace(/\{\w+\}/g, '000').length;
const words = (min: number, max: number) => z.string().refine((s) => length(s) >= min && length(s) <= max, `must be ${min} to ${max} characters (a {figure} counts as 3)`);
const sentences = z.array(z.string().min(1)).default([]);
/** One part of a page: its heading, the text under it, a small note, and a list (an item is one or more sentences). */
const section = z.object({ heading: z.string().min(1).optional(), text: sentences, note: sentences,
  items: z.array(z.union([z.string().min(1), z.array(z.string().min(1))])).default([]) }).strict();
const pages = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/pages' }),
  schema: z.object({
    // Titles, descriptions, headings and intros can hold figures as {name} (src/lib/site/page-words.ts).
    title: words(20, 110),
    description: words(70, 160),
    heading: z.string().min(1),
    /** The introduction, one sentence per item, for pages built from data. Written articles use the Markdown body. */
    intro: z.array(z.string().min(1)).default([]),
    /** Words for the parts of the page, by id. */
    sections: z.record(z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/), section).default({}),
    summary: z.string().optional(),
    order: z.number().default(99),
    article: z.boolean().default(false),
    related: z.array(z.object({ path: z.string().regex(/^([a-z0-9-]+\/)*$/), label: z.string().min(1) })).default([]),
    sources: z.array(source).default([]),
  }),
});

/** Facts: src/content/facts.yaml. Each one cites a verified place record or its own source. */
const facts = defineCollection({
  loader: file('src/content/facts.yaml'),
  schema: z.object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    text: z.string().min(40).max(200),
    /** County next door the fact is about (FIPS); left out for Madison. */
    county: z.enum(regionCounties().filter((c) => c.role === 'edge').map((c) => c.fips)).optional(),
    place: placeId.optional(),
    source: z.object({ name: z.string().min(1), url: https }).strict().optional(),
  }).strict().refine((f) => !!f.place !== !!f.source, { message: 'cite exactly one of place or source' }),
});

export const collections = { places, pages, facts };
