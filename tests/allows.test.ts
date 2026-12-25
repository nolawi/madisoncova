import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ALLOWS, parseAllows } from '../src/lib/site/allows';
import { allowsBlock } from '../src/lib/pages/home/allows';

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
    expect(b.cta.source.url).toMatch(/^https:\/\/www\.madisonco\.virginia\.gov\//);
  });
  it('adds up the permit fees of the example house from the steps (#144)', () => {
    const b = allowsBlock();
    expect(ALLOWS.steps.filter((s) => s.fee).map((s) => s.fee!.amount)).toEqual([525, 100, 100, 846]);
    expect(b.fees.summary).toMatch(/2,000 square foot house .* about \$1,600\./);
    expect(b.fees.sources.length).toBeGreaterThan(0);
    const building = ALLOWS.steps.find((s) => s.step === 'Building permit')!.fee!;
    expect(building.amount).toBe(Math.round(2000 * (0.18 + 3 * 0.07) * 1.02 + 50));
  });
  it('rejects a bad district code and an unknown source', () => {
    const text = fs.readFileSync('src/content/allows.yaml', 'utf8');
    expect(() => parseAllows(text.replace('code: A-1', 'code: farm'))).toThrow(/districts\.1\.code/);
    expect(() => parseAllows(text.replaceAll('{total}', 'a lot'))).toThrow(/total/);
    expect(() => parseAllows(text.replace('checked: 2026-11-30', 'checked: soon'))).toThrow(/checked/);
  });
});
