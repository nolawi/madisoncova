import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { downtownBlock } from '../src/lib/pages/home';
import { DOWNTOWN, parseDowntown } from '../src/lib/site/downtown';

describe('downtown Madison is changing (#79)', () => {
  it('shows each auction parcel with its mapped acres, its listing and a parcel link', () => {
    const b = downtownBlock('/', [{ name: 'Banco', minutes: 7 }, { name: 'Graves Mill', minutes: 19 }]);
    expect(b.rows.map((r) => r.parcel)).toEqual(DOWNTOWN.parcels.map((p) => p.parcel));
    for (const r of b.rows) {
      expect(r.acres).toMatch(/acres$/);
      expect(r.source.url).toMatch(/^https:\/\//);
      expect(r.href).toBe(`/parcels/?q=${r.parcel}`);
    }
    expect(b.near).toMatch(/7 to 19 minutes/);
  });
  it('rejects a malformed tax map ID', () => {
    const text = fs.readFileSync('src/content/downtown.yaml', 'utf8');
    expect(() => parseDowntown(text.replace('parcel: 39A-16', 'parcel: downtown'))).toThrow(/parcels\.0\.parcel/);
  });
});
