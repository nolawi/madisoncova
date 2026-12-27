// Chart and table captions live in src/content/captions.yaml, and nowhere else.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { captionFor, chartWords, parseCaptions } from '../src/lib/site/captions';

const files = (fs.readdirSync('src', { recursive: true }) as string[]).filter((f) => /\.(astro|ts)$/.test(f)).map((f) => path.join('src', f));
const read = (f: string) => fs.readFileSync(f, 'utf8');
const CAPTIONS = parseCaptions(read('src/content/captions.yaml'));

describe('captions', () => {
  it('fill in their figures, and reject an unknown id, an empty figure and a caption that is too short', () => {
    expect(chartWords('permits-by-year').title).toBeTruthy();
    expect(captionFor('nearby-values', { month: 'June 2026' })).toContain('June 2026');
    expect(() => captionFor('nope')).toThrow(/no caption "nope"/);
    expect(() => captionFor('nearby-values', { month: null })).toThrow(/no value/);
    expect(() => parseCaptions('x:\n  caption: too\n')).toThrow();
  });

  it('are all used', () => {
    const code = files.map(read).join('\n');
    for (const id of Object.keys(CAPTIONS)) expect(code.includes(`'${id}'`), `${id} is not used: delete it from src/content/captions.yaml`).toBe(true);
  });

  // Words typed as a caption (text that starts with a chart's own title is fine): caption="…", caption={`…`}, <caption>…</caption>, or a DataTable's screen-reader label.
  const TYPED = /\bcaption=(?:"|\{\s*["'`](?!\$\{))|<caption[^>]*>\s*[^\s{$<]|<DataTable\b[^>]*?\blabel=(?:"|\{\s*["'`](?!\$\{))/;
  it('are never typed into a component', () => {
    for (const s of ['<Bars caption="Homes" />', '<T caption={`Homes ${n}`} />', '<caption id="a">Homes</caption>', '<DataTable stack label="Homes"']) expect(s).toMatch(TYPED);
    for (const f of files) expect(read(f), `${f}: put the caption in src/content/captions.yaml (docs/CONTENT.md, "Captions")`).not.toMatch(TYPED);
  });
});
