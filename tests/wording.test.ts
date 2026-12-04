// Visitor-facing words (#180): the focus area is "toward the Blue Ridge", never "west of town" or "west of Madison".
// Code comments and the `west` area id can keep the word; the text a visitor reads cannot.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const BANNED = /west of (the )?(town|madison)/i;
const ROOTS = ['src/content', 'src/pages', 'src/components', 'src/lib/pages', 'src/lib/figures', 'data/manual'];
const EXT = /\.(ya?ml|md|astro|ts)$/;
// A comment line: YAML/shell #, // or a JSDoc/block-comment line.
const COMMENT = /^\s*(#|\/\/|\*|\/\*)/;

function files(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? files(p) : EXT.test(e.name) ? [p] : [];
  });
}

describe('visitor-facing wording', () => {
  it('never says "west of town" or "west of Madison" outside comments', () => {
    const hits: string[] = [];
    for (const f of ROOTS.flatMap(files)) {
      fs.readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
        const code = line.replace(/\s\/\/.*$/, '');
        if (!COMMENT.test(line) && BANNED.test(code)) hits.push(`${f}:${i + 1}`);
      });
    }
    expect(hits).toEqual([]);
  });
});
