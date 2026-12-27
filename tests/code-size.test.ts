// scripts/code-size.mjs (issue #181): which files count where, the block in docs/CODE-SIZE.md, and the markers.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { areaOf, render, splice, tally } from '../scripts/code-size.mjs';

describe('code size', () => {
  it('sorts files into areas and skips generated data, lockfiles and images', () => {
    expect(areaOf('src/lib/figures/permits.ts')).toBe('Site code');
    expect(areaOf('src/content/build.yaml')).toBe('Content');
    expect(areaOf('pipeline/places.py')).toBe('Pipeline');
    expect(areaOf('pipeline/tests/test_places.py')).toBe('Tests');
    expect(areaOf('.github/workflows/ci.yml')).toBe('Scripts and CI');
    expect(areaOf('docs/CONTENT.md')).toBe('Docs');
    expect(areaOf('data/published/sales.json')).toBeNull();
    expect(areaOf('package-lock.json')).toBeNull();
    expect(areaOf('public/og.png')).toBeNull();
  });

  it('tallies git grep counts and renders the table and chart', () => {
    const day1 = tally('a:src/a.ts:10\na:tests/a.test.ts:5\na:data/published/x.json:999');
    const day9 = tally('b:src/a.ts:30\nb:src/b.astro:12\nb:tests/a.test.ts:5\nb:README.md:40');
    const block = render([{ day: '2026-11-29', size: day1 }, { day: '2026-12-01', size: day1 }, { day: '2026-12-07', size: day9 }]);
    expect(block).toContain('| Site code | 2 | 42 | +32 |');
    expect(block).toContain('| Tests | 1 | 5 | 0 |');
    expect(block).toContain('| **Total** | **4** | **87** | **+72** |');
    expect(block).toContain('since 2026-11-29');
    expect(block).toContain('line [15, 15, 87]');
  });

  it('replaces only the block between the markers', () => {
    const doc = fs.readFileSync('docs/CODE-SIZE.md', 'utf8');
    const next = splice('before\n<!-- code-size:start -->\nold\n<!-- code-size:end -->\nafter', '<!-- code-size:start -->new<!-- code-size:end -->');
    expect(next).toBe('before\n<!-- code-size:start -->new<!-- code-size:end -->\nafter');
    expect(() => splice('no markers', 'x')).toThrow();
    expect(doc).toMatch(/<!-- code-size:start -->[\s\S]+```mermaid[\s\S]+<!-- code-size:end -->/);
  });
});
