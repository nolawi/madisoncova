// Loads and checks src/content/sections.yaml: the one place that lists the site's sections.
// Navigation, breadcrumbs, the homepage hub, the footer, sharing images, official sources and the test page lists
// all come from here, so adding or renaming a section is a single YAML edit (docs/CONTENT.md).
import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'yaml';
import { z } from 'astro/zod';

const Path = z.string().regex(/^([a-z0-9-]+\/)+$/, 'a path like "growth/" (no leading slash, trailing slash)');
const Source = z.object({ name: z.string().min(1), url: z.string().regex(/^https:\/\/\S+$/, 'an https URL'), note: z.string().min(1) }).strict();
const Image = z.object({ kicker: z.string(), title: z.string(), sub: z.string(), alt: z.string() }).strict();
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
const Registry = z.object({
  sections: z.array(Section).min(1),
  home: z.object({ official: z.array(z.string()).default([]), test: z.array(z.string()).default(['/']) }).strict(),
  menu: z.array(Path),
  pages: z.record(z.string(), z.string()).default({}),
  sources: z.record(z.string(), Source),
}).strict().superRefine((r, ctx) => {
  const paths = new Set(r.sections.map((s) => s.path));
  const keys = new Set<string>();
  for (const s of r.sections) {
    if (keys.has(s.key)) ctx.addIssue({ code: 'custom', message: `duplicate section key ${s.key}` });
    keys.add(s.key);
    for (const o of s.official) if (!r.sources[o]) ctx.addIssue({ code: 'custom', message: `${s.path}: unknown source ${o}` });
  }
  for (const o of r.home.official) if (!r.sources[o]) ctx.addIssue({ code: 'custom', message: `home: unknown source ${o}` });
  for (const m of r.menu) if (!paths.has(m)) ctx.addIssue({ code: 'custom', message: `menu: ${m} is not a section` });
});

type SectionDef = z.infer<typeof Section>;
type SourceDef = z.infer<typeof Source>;
type RegistryDef = z.infer<typeof Registry>;

const REGISTRY_FILE = path.resolve(process.cwd(), 'src/content/sections.yaml');

/** Parse and validate a registry document; throws with every problem listed. */
export function parseRegistry(text: string): RegistryDef {
  const r = Registry.safeParse(parse(text));
  if (!r.success) throw new Error(`src/content/sections.yaml: ${r.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ')}`);
  return r.data;
}

export const REGISTRY: RegistryDef = parseRegistry(fs.readFileSync(REGISTRY_FILE, 'utf8'));
export const SECTIONS = REGISTRY.sections;

/** Section that owns a path relative to the base ('' = homepage → undefined). */
export function sectionFor(rel: string): SectionDef | undefined {
  return SECTIONS.filter((s) => rel.startsWith(s.path) || rel.split('/')[0] + '/' === s.path.split('/')[0] + '/')
    .sort((a, b) => b.path.length - a.path.length)[0];
}

/** Official sources for a path ('' = homepage). */
export function sourcesFor(rel: string): SourceDef[] {
  const keys = rel === '' ? REGISTRY.home.official : sectionFor(rel)?.official ?? [];
  return keys.map((k) => REGISTRY.sources[k]);
}

/** True when a path relative to the base is one of the site's sections. */
export const isSection = (rel: string) => SECTIONS.some((s) => s.path === rel);

/** Every page the smoke and accessibility checks visit. */
export const TEST_PAGES = [...REGISTRY.home.test, ...SECTIONS.flatMap((s) => s.test)];
