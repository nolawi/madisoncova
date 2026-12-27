// Docs and comments point at files and sections that exist, so a rename can't leave a wrong pointer behind.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

const tracked = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' }).split('\n').filter((f) => f && fs.existsSync(f));
// Tests make up file names on purpose; generated data and lockfiles hold no pointers.
const FILES = tracked.filter((f) => /\.(ts|js|mjs|astro|py|css|ya?ml|md|sh)$/.test(f) && !/^(data\/published|tests|pipeline\/tests)\//.test(f));

// A path from the repository root. `data/x.geojson` alone is an address on the site, not a file.
const PATH = /(?<![\w./-])(?:src|docs|pipeline|scripts|tests|data\/(?:manual|published))\/[\w./[\]-]*\.(?:ts|js|mjs|astro|py|css|ya?ml|md|sh|json|geojson)\b/g;
// `docs/CONTENT.md ("Charts")`, `docs/CONTENT.md "Charts"` and `"Charts" in docs/CONTENT.md`.
const SECTION = [/(docs\/[A-Z-]+\.md|README\.md)`?,?\s+\(?"([^"\n]+)"/g, /"([^"\n]+)" in\s+`?(docs\/[A-Z-]+\.md|README\.md)/g];

export function wrongPaths(text: string, exists: (f: string) => boolean): string[] {
  return [...new Set(text.match(PATH) ?? [])].filter((p) => !exists(p));
}

export function wrongSections(text: string, headings: (doc: string) => string[]): string[] {
  return SECTION.flatMap((re) => [...text.matchAll(re)].map(([, a, b]) => (a.endsWith('.md') ? [a, b] : [b, a])))
    .filter(([doc, name]) => !headings(doc).includes(name)).map(([doc, name]) => `${doc} "${name}"`);
}

const headings = (doc: string) => [...fs.readFileSync(doc, 'utf8').matchAll(/^#+ (.+)$/gm)].map((m) => m[1]);

describe('pointers in docs and comments', () => {
  it('finds a missing file and a missing section', () => {
    expect(wrongPaths('see src/a.ts, src/b.ts and data/x.geojson', (f) => f === 'src/a.ts')).toEqual(['src/b.ts']);
    const has = () => ['Charts'];
    expect(wrongSections('docs/CONTENT.md "Charts", (docs/CONTENT.md, "Colors") and "Maps" in `docs/CONTENT.md`', has))
      .toEqual(['docs/CONTENT.md "Colors"', 'docs/CONTENT.md "Maps"']);
  });
  it('every file and section named in the repository exists', () => {
    const wrong = FILES.flatMap((f) => {
      const text = fs.readFileSync(f, 'utf8');
      return [...wrongPaths(text, fs.existsSync), ...wrongSections(text, headings)].map((w) => `${f}: ${w}`);
    });
    expect(wrong).toEqual([]);
  });
});
