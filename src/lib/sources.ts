// Loads and checks src/content/sources.yaml: every official source and outside link the site shows, by key.
import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'yaml';
import { z } from 'astro/zod';

const Key = z.string().regex(/^[a-z][A-Za-z0-9]*$/, 'a camelCase key');
const Source = z.object({
  name: z.string().min(1),
  label: z.string().min(1).optional(),
  url: z.string().regex(/^https:\/\/\S+$/, 'an https URL'),
  note: z.string().min(1),
}).strict();
const File = z.object({
  sources: z.record(Key, Source),
  lists: z.record(Key, z.array(z.string()).min(1)).default({}),
}).strict().superRefine((f, ctx) => {
  const seen = new Map<string, string>();
  for (const [k, s] of Object.entries(f.sources)) {
    if (seen.has(s.url)) ctx.addIssue({ code: 'custom', message: `${k}: same URL as ${seen.get(s.url)}` });
    seen.set(s.url, k);
  }
  for (const [name, keys] of Object.entries(f.lists)) {
    for (const k of keys) if (!f.sources[k]) ctx.addIssue({ code: 'custom', message: `lists.${name}: unknown source ${k}` });
  }
});

export type SourceDef = z.infer<typeof Source>;
type SourcesFile = z.infer<typeof File>;

/** Parse and validate a sources document; throws with every problem listed. */
export function parseSources(text: string): SourcesFile {
  const r = File.safeParse(parse(text));
  if (!r.success) throw new Error(`src/content/sources.yaml: ${r.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ')}`);
  return r.data;
}

const FILE = parseSources(fs.readFileSync(path.resolve(process.cwd(), 'src/content/sources.yaml'), 'utf8'));

/** True when the key names a source. */
export const hasSource = (key: string) => key in FILE.sources;

/** One source by key; throws on an unknown key so a typo fails the build. */
export function source(key: string): SourceDef {
  const s = FILE.sources[key];
  if (!s) throw new Error(`src/content/sources.yaml: unknown source ${key}`);
  return s;
}

/** Sources by key, in the order given. */
export const sources = (...keys: string[]) => keys.map(source);

/** A named link list from `lists`. */
export function sourceList(name: string): SourceDef[] {
  const keys = FILE.lists[name];
  if (!keys) throw new Error(`src/content/sources.yaml: unknown list ${name}`);
  return sources(...keys);
}

/** Link text for a source shown on its own: its label, else its name. */
export const linkText = (s: SourceDef) => s.label ?? s.name;

/** Every source URL (for tests). */
export const SOURCE_URLS = Object.values(FILE.sources).map((s) => s.url);
