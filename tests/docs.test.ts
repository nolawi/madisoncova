// Docs stay few and findable: every Markdown doc in the repo root and docs/ is linked from the README.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('docs', () => {
  const readme = fs.readFileSync('README.md', 'utf8');
  it('links every doc from the README', () => {
    const docs = [
      ...fs.readdirSync('.').filter((f) => f.endsWith('.md') && f !== 'README.md'),
      ...fs.readdirSync('docs').filter((f) => f.endsWith('.md')).map((f) => `docs/${f}`),
    ];
    for (const d of docs) expect(readme.includes(`(${d})`), d).toBe(true);
  });
});
