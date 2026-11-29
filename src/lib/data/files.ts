// The one place the site reads files at build time. Every reader validates what it reads with a Zod schema
// and fails the build with the file name and every problem found.
import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'yaml';
import type { z } from 'astro/zod';

const ROOT = process.cwd();

/** Absolute path for a path relative to the repository root. */
const fromRoot = (rel: string) => path.resolve(ROOT, rel);

/** Validate parsed data against a schema; throws `<file>: <path> <message>; ...` on failure. */
function check<S extends z.ZodType>(file: string, schema: S, value: unknown): z.infer<S> {
  const r = schema.safeParse(value);
  if (!r.success) throw new Error(`${file}: ${r.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ')}`);
  return r.data;
}

/** Validate YAML text as if it were `file` (tests use this to try broken copies). */
export const checkYaml = <S extends z.ZodType>(file: string, schema: S, text: string): z.infer<S> => check(file, schema, parse(text));

/** Read and validate a YAML file (path relative to the repository root). */
export const readYaml = <S extends z.ZodType>(file: string, schema: S): z.infer<S> =>
  checkYaml(file, schema, fs.readFileSync(fromRoot(file), 'utf8'));

/** Read and validate a JSON file, or return null when it does not exist (path relative to the repository root). */
export function readJson<S extends z.ZodType>(file: string, schema: S): z.infer<S> | null {
  const p = fromRoot(file);
  return fs.existsSync(p) ? check(file, schema, JSON.parse(fs.readFileSync(p, 'utf8'))) : null;
}

/** Raw text of a file, or null when it does not exist (for passing published files straight through). */
export function readText(file: string): string | null {
  const p = fromRoot(file);
  return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null;
}
