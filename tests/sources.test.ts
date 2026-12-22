import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import { parseSources, source, sourceList, SOURCE_URLS } from '../src/lib/site/sources';

const text = fs.readFileSync('src/content/sources.yaml', 'utf8');
const walk = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));

describe('source registry', () => {
  it('fails on an unknown key or list', () => {
    expect(source('county').url).toMatch(/^https:\/\//);
    expect(() => source('nope')).toThrow(/unknown source nope/);
    expect(() => sourceList('nope')).toThrow(/unknown list nope/);
    expect(() => parseSources(text.replace('historyMore: [dhrMadison,', 'historyMore: [nope,'))).toThrow(/unknown source nope/);
  });
  it('rejects a URL listed twice and non-https URLs', () => {
    expect(() => parseSources(text.replace('url: "https://mcaaha.org/"', 'url: "https://vgin.vdem.virginia.gov/"'))).toThrow(/same URL as/);
    expect(() => parseSources(text.replace('url: "https://mcaaha.org/"', 'url: "http://mcaaha.org/"'))).toThrow(/https/);
  });
  it('keeps each source URL in this one file: no page, component or library repeats it', () => {
    const files = walk('src').filter((f) => /\.(ts|astro|md|mjs)$/.test(f));
    for (const f of files) {
      const body = fs.readFileSync(f, 'utf8');
      // A written article cites single records (one register entry) that sit under a source's landing page, so in
      // Markdown only the landing page itself counts as a repeat. Code may not hold any URL under a source.
      const urls = f.endsWith('.md') ? new Set(body.match(/https?:\/\/[^\s"'<>)]+/g)) : null;
      for (const u of SOURCE_URLS) expect(urls ? urls.has(u) : body.includes(u), `${f} repeats ${u}`).toBe(false);
    }
  });
  it('shows the landing page of every pipeline source that has one', () => {
    const pipeline = parse(fs.readFileSync('pipeline/sources.yaml', 'utf8')).sources as Record<string, { landing_page?: string }>;
    for (const [k, s] of Object.entries(pipeline)) if (s.landing_page) expect(SOURCE_URLS, k).toContain(s.landing_page);
  });
  it('never links a URL template on /about/data/ (a {year} placeholder is a dead link)', () => {
    const pipeline = parse(fs.readFileSync('pipeline/sources.yaml', 'utf8')).sources as Record<string, { landing_page?: string; url?: string; api?: string }>;
    for (const [k, s] of Object.entries(pipeline)) expect(s.landing_page || s.url || s.api, k).not.toMatch(/[{}]/);
  });
});
