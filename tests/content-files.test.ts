// Every file an editor can change is listed in docs/CONTENT.md, so nobody has to guess where the words are.
import fs from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';

it('docs/CONTENT.md lists every content file', () => {
  const table = [...fs.readFileSync('docs/CONTENT.md', 'utf8').matchAll(/^\| `((?:src\/content|data\/manual)\/[^`]+)` \|/gm)].map((m) => m[1]);
  const files = ['src/content', 'data/manual'].flatMap((d) => (fs.readdirSync(d, { recursive: true }) as string[]).map((f) => path.posix.join(d, f)))
    .filter((f) => /\.(ya?ml|md)$/.test(f));
  expect(files.length).toBeGreaterThan(20);
  const missing = files.filter((f) => !table.some((row) => path.matchesGlob(f, row)));
  expect(missing, 'add a row to the file table in docs/CONTENT.md').toEqual([]);
  expect(table.filter((row) => !files.some((f) => path.matchesGlob(f, row))), 'rows for files that are gone').toEqual([]);
});
