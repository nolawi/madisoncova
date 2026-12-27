// Loads and checks src/content/sections.yaml: the one place that lists the site's sections.
// Navigation, breadcrumbs, the homepage hub, the footer, sharing images, which official sources each section shows
// (from src/content/sources.yaml) and the test page lists
// all come from here, so adding or renaming a section is a single YAML edit (docs/CONTENT.md).
import { z } from 'astro/zod';
import { checkYaml, readYaml } from '../data/files';
import { hasSource, sources, type SourceDef } from './sources';

const Path = z.string().regex(/^([a-z0-9-]+\/)+$/, 'a path like "growth/" (no leading slash, trailing slash)');
const Image = z.object({ kicker: z.string(), title: z.string(), sub: z.string(), alt: z.string() }).strict();
const Text = z.string().min(1);
const Section = z.object({
  path: Path,
  key: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string().min(1),
  nav: z.string().optional(),
  crumb: z.string().optional(),
  hub: z.boolean().default(false),
  image: Image.optional(),
  official: z.array(z.string()).default([]),
  test: z.array(z.string().startsWith('/')).default([]),
}).strict();
const HomeSection = z.enum(['map', 'pitch', 'land', 'build', 'downtown', 'allows', 'topSales', 'latest', 'hub']);
const HomeOrder = z.array(HomeSection).refine(
  (order) => order.length === HomeSection.options.length && new Set(order).size === order.length,
  'home.order must include every homepage section exactly once',
).refine((order) => order.slice(0, 2).includes('map'), 'map must be in the first two homepage sections');
const Registry = z.object({
  sections: z.array(Section).min(1),
  home: z.object({
    official: z.array(z.string()).default([]),
    test: z.array(z.string()).default(['/']),
    order: HomeOrder,
    disclosures: z.object({ more: z.string(), figures: z.string(), geography: z.string(), sources: z.string(), forSale: z.string() }).strict(),
    zipLink: z.string().min(1),
    jumps: z.array(z.object({ anchor: z.string().regex(/^[a-z][a-z0-9-]*$/), label: z.string().min(1) }).strict()),
  }).strict(),
  maps: z.object({
    about: Text, frame: Text, faded: Text, insideOnly: Text, lotsOutside: Text, select: Text, parcel: Text, keyboard: Text, zoom: Text, credit: Text,
    park: z.object({ label: z.string().min(1), legend: z.string().min(1) }).strict(),
  }).strict(),
  notices: z.object({ missing: Text, noSeries: Text, reliability: Text }).strict(),
  menu: z.array(Path),
  pages: z.record(z.string(), z.string()).default({}),
}).strict().superRefine((r, ctx) => {
  const paths = new Set(r.sections.map((s) => s.path));
  const keys = new Set<string>();
  for (const s of r.sections) {
    if (keys.has(s.key)) ctx.addIssue({ code: 'custom', message: `duplicate section key ${s.key}` });
    keys.add(s.key);
    for (const o of s.official) if (!hasSource(o)) ctx.addIssue({ code: 'custom', message: `${s.path}: unknown source ${o}` });
  }
  for (const o of r.home.official) if (!hasSource(o)) ctx.addIssue({ code: 'custom', message: `home: unknown source ${o}` });
  for (const m of r.menu) if (!paths.has(m)) ctx.addIssue({ code: 'custom', message: `menu: ${m} is not a section` });
});

type SectionDef = z.infer<typeof Section>;
type RegistryDef = z.infer<typeof Registry>;


/** Parse and validate a registry document; throws with every problem listed. */
export const parseRegistry = (text: string): RegistryDef => checkYaml('src/content/sections.yaml', Registry, text);

export const REGISTRY: RegistryDef = readYaml('src/content/sections.yaml', Registry);
export const SECTIONS = REGISTRY.sections;

/** Section that owns a path relative to the base ('' = homepage → undefined). */
export function sectionFor(rel: string): SectionDef | undefined {
  return SECTIONS.filter((s) => rel.startsWith(s.path) || rel.split('/')[0] + '/' === s.path.split('/')[0] + '/')
    .sort((a, b) => b.path.length - a.path.length)[0];
}

/** Official sources for a path ('' = homepage). */
export function sourcesFor(rel: string): SourceDef[] {
  const keys = rel === '' ? REGISTRY.home.official : sectionFor(rel)?.official ?? [];
  return sources(...keys);
}

/** True when a path relative to the base is one of the site's sections. */
export const isSection = (rel: string) => SECTIONS.some((s) => s.path === rel);

/** Every page the smoke and accessibility checks visit. */
