// The site is a hub, not a pile of pages: new content goes into src/content/ or data/manual/, never a new file
// under src/pages/. This list is the complete set of route files. Changing it is a deliberate decision that
// needs the owner's agreement (see docs/CONTENT.md, "No new pages").
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ALLOWED = [
  'about/data.astro',
  'data/[name].geojson.ts',
  'data/parcel-index.json.ts',
  'growth/[slug].astro',
  'growth/index.astro',
  'history/[slug].astro',
  'history/black-population.astro',
  'history/construction.astro',
  'history/index.astro',
  'history/landmarks.astro',
  'index.astro',
  'map/index.astro',
  'market/index.astro',
  'parcels/index.astro',
  'places/index.astro',
  'robots.txt.ts',
  'sales/index.astro',
  'zip/[zip].astro',
];

function walk(dir: string, base = dir): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p, base) : [path.relative(base, p).split(path.sep).join('/')];
  });
}

describe('no new pages', () => {
  it('src/pages holds only the agreed templates', () => {
    const extra = walk('src/pages').filter((f) => !ALLOWED.includes(f));
    expect(extra, `New page files are not allowed; put content in src/content/ or data/manual/ instead (docs/CONTENT.md): ${extra.join(', ')}`).toEqual([]);
  });
  it('pages only render: frontmatter is imports plus one loader call (at most 25 lines)', () => {
    for (const f of walk('src/pages').filter((x) => x.endsWith('.astro'))) {
      const fm = fs.readFileSync(`src/pages/${f}`, 'utf8').split(/^---$/m)[1] ?? '';
      expect(fm.trim().split('\n').length, `${f}: move logic into a loader in src/lib/pages/`).toBeLessThanOrEqual(25);
    }
  });
});
