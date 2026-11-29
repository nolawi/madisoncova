import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { resolveFacts, type FactEntry } from '../src/lib/site/facts';
import { allPlaces } from '../src/lib/site/places';

const entries: FactEntry[] = parse(fs.readFileSync('src/content/facts.yaml', 'utf8'));

describe('facts (src/content/facts.yaml)', () => {
  it('has unique ids and one sentence each', () => {
    expect(new Set(entries.map((f) => f.id)).size).toBe(entries.length);
    for (const f of entries) expect(f.text.trim()).toMatch(/^[A-Z][^]*\.$/);
  });
  it('cites a verified place or an https source for every fact', () => {
    const facts = resolveFacts(entries, allPlaces());
    expect(facts).toHaveLength(entries.length);
    for (const f of facts) {
      expect(f.sourceUrl).toMatch(/^https:\/\//);
      if (f.href) expect(f.href).toMatch(/^places\/#[a-z0-9-]+$/);
    }
  });
  it('rejects a fact that cites an unknown place', () => {
    expect(() => resolveFacts([{ id: 'x', text: 'A made-up fact.', place: 'mcva-nowhere' }], allPlaces())).toThrow(/unknown place/);
  });
});
