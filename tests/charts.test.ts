import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { barGeometry, flagNote, fmtFull, fmtShort, hbarGeometry, labelEvery, lineGeometry, niceTicks, sparkGeometry, xLabel } from '../src/lib/figures/charts';
import { comparePanels } from '../src/lib/figures/compare';
import { chartWords, parseCharts } from '../src/lib/site/charts';

describe('shared chart geometry', () => {
  it('picks nice ticks from the data, including zero', () => {
    expect(niceTicks(0, 87)).toEqual([0, 25, 50, 75, 100]);
    expect(niceTicks(-12, 30)).toEqual([-20, 0, 20, 40]);
    expect(niceTicks(0, 0)).toEqual([0, 0.25, 0.5, 0.75, 1]);
  });
  it('formats values short for axes and in full for tables', () => {
    expect(fmtShort(412_000, 'usd')).toBe('$412k');
    expect(fmtShort(1_250_000, 'usdk')).toBe('$1.3M');
    expect(fmtFull(412_345, 'usd')).toBe('$412,345');
    expect(fmtFull(82.44, 'spct')).toBe('+82.4%');
    expect(fmtFull(null, 'num')).toBe('—');
    expect(xLabel('2024-06')).toBe('Jun 2024');
    expect(xLabel(2024)).toBe('2024');
  });
  it('labels at most n ticks and always the last', () => {
    const show = labelEvery(25, 8);
    const shown = Array.from({ length: 25 }, (_, i) => i).filter(show);
    expect(shown.at(-1)).toBe(24);
    expect(shown.length).toBeLessThanOrEqual(8);
  });
  it('draws bars from zero, flags imputed years and leaves gaps for missing ones', () => {
    const g = barGeometry([{ x: 2020, v: 50 }, { x: 2021, v: 100, flag: 'imputed' }, { x: 2022, v: null }]);
    const zero = g.grid.find((t) => t.zero)!.y;
    expect(g.bars.map((b) => Math.round(b.y + b.h))).toEqual([Math.round(zero), Math.round(zero), Math.round(zero)]);
    expect(g.bars[1].h).toBeCloseTo(g.bars[0].h * 2, 5);
    expect(g.bars[1].flag).toBe('imputed');
    expect(g.bars[1].title).toBe('2021: 100 (imputed)');
    expect(g.bars[2].missing).toBe(true);
    for (const b of g.bars) expect(b.x + b.w).toBeLessThanOrEqual(g.W);
  });
  it('hangs negative bars below zero', () => {
    const g = barGeometry([{ x: 2020, v: -10 }, { x: 2021, v: 20 }]);
    const zero = g.grid.find((t) => t.zero)!.y;
    expect(g.bars[0].y).toBeCloseTo(zero, 5);
    expect(g.bars[1].y + g.bars[1].h).toBeCloseTo(zero, 5);
  });
  it('lines share x positions, break at gaps and mark flags', () => {
    const g = lineGeometry([
      { name: 'A', points: [{ x: 2020, v: 1 }, { x: 2021, v: null }, { x: 2022, v: 3, flag: 'estimated' }] },
      { name: 'B', points: [{ x: 2020, v: 2 }, { x: 2022, v: 2 }] },
    ]);
    expect(g.lines[0].d.match(/M/g)).toHaveLength(2);
    expect(g.lines.map((l) => l.slot)).toEqual([1, 2]);
    expect(g.lines[0].marks[1].flag).toBe('estimated');
    expect(g.lines[0].marks[0].cx).toBe(g.lines[1].marks[0].cx);
    expect(g.ticks.map((t) => t.label)).toContain('2022');
  });
  it('handles monthly series', () => {
    const g = lineGeometry([{ name: 'A', points: [{ x: '2024-01', v: 1 }, { x: '2024-02', v: 2 }] }], 'num', { zero: false });
    expect(g.ticks.at(-1)!.label).toBe('Feb 2024');
  });
  it('draws a sparkline from first to last value, or nothing with one point', () => {
    const s = sparkGeometry([{ x: 2020, v: 1 }, { x: 2021, v: 3 }])!;
    expect(s.d.startsWith('M')).toBe(true);
    expect(s.last.v).toBe(3);
    expect(sparkGeometry([{ x: 2020, v: 1 }])).toBeNull();
  });
  it('compares rows with horizontal bars, negatives left of zero', () => {
    const g = hbarGeometry([{ label: 'A', v: 40, highlight: true }, { label: 'B', v: -10 }], 'spct');
    expect(g.hasNegative).toBe(true);
    expect(g.rows[0].x).toBeCloseTo(g.zero, 5);
    expect(g.rows[1].x + g.rows[1].w).toBeCloseTo(g.zero, 5);
    expect(g.rows[1].valueAnchor).toBe('end');
    expect(g.rows[0].value).toBe('+40%');
  });
  it('explains each flag once', () => {
    expect(flagNote(['imputed', undefined, 'imputed'])).toBe('Dashed outline = imputed: filled in by the source because no figure was reported.');
    expect(flagNote([undefined])).toBe('');
  });
});

describe('county comparison panels', () => {
  it('sorts by change, highlights the focus county and skips missing figures', () => {
    const rows = [
      { k: 'a', name: 'Alpha County', t: { change_5y: { pct: 20, from: '2021-10' } } },
      { k: 'f', name: 'Madison County', t: { change_5y: { pct: 20, from: '2021-10' } } },
      { k: 'b', name: 'Beta County', t: { change_5y: { pct: 30, from: '2021-10' } } },
      { k: 'c', name: 'Gamma County', t: {} },
    ];
    const [p] = comparePanels(rows, 'f', ['change_5y']);
    expect(p.label).toBe('5 years');
    expect(p.rows.map((r) => r.label)).toEqual(['Beta', 'Madison', 'Alpha']);
    expect(p.rows[1].highlight).toBe(true);
  });
});

describe('chart words', () => {
  it('reads src/content/charts.yaml and rejects unknown ids', () => {
    parseCharts(fs.readFileSync('src/content/charts.yaml', 'utf8'));
    expect(chartWords('permits-by-year').title).toBeTruthy();
    expect(() => chartWords('nope')).toThrow(/no chart "nope"/);
    expect(() => parseCharts('x:\n  caption: too\n')).toThrow();
  });
});
