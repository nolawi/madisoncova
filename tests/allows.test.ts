import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ALLOWS, parseAllows } from '../src/lib/site/allows';
import { allowsBlock } from '../src/lib/pages/home';

describe('what the county allows', () => {
  it('loads the copy with the three rural districts and every step linked to an official source', () => {
    expect(ALLOWS.districts.map((d) => d.code)).toEqual(['C-1', 'A-1', 'R-1']);
    const b = allowsBlock();
    for (const s of b.steps) expect(s.source.url).toMatch(/^https:\/\//);
    expect(b.ordinance.url).toMatch(/municode/);
  });
  it('rejects a bad district code and an unknown source', () => {
    const text = fs.readFileSync('src/content/allows.yaml', 'utf8');
    expect(() => parseAllows(text.replace('code: A-1', 'code: farm'))).toThrow(/districts\.1\.code/);
    expect(() => parseAllows(text.replace('checked: 2026-11-30', 'checked: soon'))).toThrow(/checked/);
  });
});
