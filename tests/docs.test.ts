// Docs stay few and findable: every Markdown doc in the repo root and docs/ is linked from the README.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('docs', () => {
  const readme = fs.readFileSync('README.md', 'utf8');
  it('links every doc from the README', () => {
    const docs = [
      ...fs.readdirSync('.').filter((f) => f.endsWith('.md')),
      ...fs.readdirSync('docs').filter((f) => f.endsWith('.md')).map((f) => `docs/${f}`),
      'docs/archive/README.md',
    ];
    for (const d of docs) expect(readme.includes(`(${d})`) || readme.includes(`(${d.replace(/README\.md$/, '')})`), d).toBe(true);
  });
  it('lists every archived file in the archive index', () => {
    const index = fs.readFileSync('docs/archive/README.md', 'utf8');
    for (const f of fs.readdirSync('docs/archive').filter((x) => x !== 'README.md')) expect(index.includes(`(${f})`), f).toBe(true);
  });
});
