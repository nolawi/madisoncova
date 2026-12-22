// Checked dates on hand-entered facts (issue #113): every one parses, none is in the future, the files that hold
// hand-entered facts all carry one, and the page shows it next to the facts. Stale dates only warn here; the weekly
// refresh PR lists them (scripts/checked_dates.py).
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { checkDates, findChecked, parseDay, STALE_AFTER } from '../src/lib/site/checked';

const yamlFiles = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.posix.join(dir, e.name);
  return e.isDirectory() ? yamlFiles(p) : /\.ya?ml$/.test(e.name) ? [p] : [];
});
const FILES = [...yamlFiles('src/content'), ...yamlFiles('data/manual')];
const DOCS = Object.fromEntries(FILES.map((f) => [f, parse(fs.readFileSync(f, 'utf8'))]));
const ALL = FILES.flatMap((f) => findChecked(f, DOCS[f]));
const TODAY = new Date().toISOString().slice(0, 10);

/** Hand-entered facts that must say when they were checked, and the component that shows them. */
const REQUIRED: [file: string, key: string, component?: string][] = [
  ['src/content/build.yaml', 'checked', 'src/components/home/BuildHere.astro'],
  ['src/content/downtown.yaml', 'checked', 'src/components/home/Downtown.astro'],
  ['src/content/allows.yaml', 'checked', 'src/components/home/CountyAllows.astro'],
  ...yamlFiles('data/manual/places').map((f): [string, string] => [f, 'meta.checked']),
];

describe('checked dates on hand-entered facts', () => {
  it('finds dates at any depth, including development cases', () => {
    const doc = { checked: '2026-01-02', places: [{ development: { last_checked: '2026-01-03' } }], note: 'checked 2026-01-04' };
    expect(findChecked('x.yaml', doc).map((d) => [d.path, d.value])).toEqual([
      ['checked', '2026-01-02'], ['places.0.development.last_checked', '2026-01-03'],
    ]);
  });
  it('accepts only real YYYY-MM-DD days', () => {
    expect(parseDay('2026-11-30')).toBe('2026-11-30');
    expect(parseDay(new Date('2026-11-30T00:00:00Z'))).toBe('2026-11-30');
    for (const bad of ['2026-02-30', '2026-13-01', '11/30/2026', '2026-11', '', null, 20261130]) expect(parseDay(bad)).toBeNull();
  });
  it('fails a bad or future date and warns on a stale one, listings sooner than other facts', () => {
    const d = (file: string, value: unknown) => ({ file, path: 'checked', value });
    const r = checkDates([
      d('src/content/build.yaml', '2026-01-01'), d('src/content/allows.yaml', '2026-01-01'),
      d('a.yaml', '2026-99-01'), d('b.yaml', '2026-03-02'), d('c.yaml', undefined),
    ], '2026-03-01');
    expect(r.errors).toEqual([
      'a.yaml: checked is not a YYYY-MM-DD date ("2026-99-01")',
      'b.yaml: checked 2026-03-02 is in the future',
      'c.yaml: checked is not a YYYY-MM-DD date (undefined)',
    ]);
    expect(r.stale).toEqual([`src/content/build.yaml: checked is 2026-01-01, 59 days old (re-check every ${STALE_AFTER.listing} days)`]);
  });

  it('every hand-entered fact file carries a checked date', () => {
    for (const [file, key] of REQUIRED) {
      expect(ALL.some((d) => d.file === file && d.path === key), `${file}: add ${key}: YYYY-MM-DD`).toBe(true);
    }
    // Each development case says when it was last compared with the county agendas.
    const cases = (DOCS['data/manual/places/developments.yaml'].places as { development?: unknown }[]).filter((p) => p.development);
    expect(ALL.filter((d) => d.path.endsWith('development.last_checked'))).toHaveLength(cases.length);
  });
  it('every checked date in src/content and data/manual parses and is not in the future', () => {
    expect(ALL.length).toBeGreaterThan(5);
    const { errors, stale } = checkDates(ALL, TODAY);
    expect(errors).toEqual([]);
    // Stale facts are a reminder, not a failure; the weekly refresh PR lists them too.
    for (const s of stale) console.warn(`stale: ${s}`);
  });
  it('the page shows the checked date next to the facts', () => {
    for (const [, , component] of REQUIRED) {
      if (!component) continue;
      const src = fs.readFileSync(component, 'utf8');
      expect(src, `${component} should render {checked}`).toMatch(/[Cc]hecked \{checked\}/);
    }
  });
});
