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
  it('links the conservation easement map in step 1 (#161) and ends with a button to the planning office (#163)', () => {
    const b = allowsBlock();
    expect(b.steps[0].also.map((x) => x.url)).toContain('https://vof.maps.arcgis.com/');
    expect(b.steps[0].detail).toMatch(/easement/);
    expect(b.cta.label).toBe('Talk to planning');
    expect(b.cta.source.url).toMatch(/^https:\/\/www\.madisonco\.virginia\.gov\//);
  });
  it('rejects a bad district code and an unknown source', () => {
    const text = fs.readFileSync('src/content/allows.yaml', 'utf8');
    expect(() => parseAllows(text.replace('code: A-1', 'code: farm'))).toThrow(/districts\.1\.code/);
    expect(() => parseAllows(text.replace('checked: 2026-11-30', 'checked: soon'))).toThrow(/checked/);
  });
});
