// Geometry and formats for the shared secondary charts (src/components/charts/). Pure: no file reads, no Astro.
// See docs/CONTENT.md "Charts".
import { homeValue, usd } from './format';

/** Why a point is drawn differently: every chart marks these the same way and explains them in the caption. */
export type Flag = 'imputed' | 'estimated' | 'outlier' | 'partial';
const FLAG_NOTES: Record<Flag, string> = {
  imputed: 'filled in by the source because no figure was reported',
  estimated: 'an estimate',
  outlier: 'an unusual value, kept as reported',
  partial: 'a partial period',
};

/** One value at one x position (a year like 2024, or a month like "2024-06"). `v` null leaves a gap. */
export interface Point { x: number | string; v: number | null; flag?: Flag; note?: string }
export interface Series { name: string; points: Point[]; highlight?: boolean }
/** A labelled row for horizontal bars (comparisons). */
export interface Row { label: string; v: number | null; highlight?: boolean; note?: string; flag?: Flag }

/** `home` is a Zillow typical home value, rounded as homeValue does everywhere else. */
export type ValueFormat = 'num' | 'usd' | 'usdk' | 'home' | 'pct' | 'spct' | 'rate';

/** Full value for tables and tooltips. */
export function fmtFull(v: number | null | undefined, f: ValueFormat): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  if (f === 'home') return homeValue(v);
  if (f === 'usd' || f === 'usdk') return usd(v);
  if (f === 'rate') return `$${v.toFixed(3).replace(/0$/, '')}`;
  if (f === 'pct') return `${round1(v)}%`;
  if (f === 'spct') return `${v > 0 ? '+' : ''}${round1(v)}%`;
  return round1(v).toLocaleString('en-US');
}

/** Short value for axis ticks and bar-end labels. */
export function fmtShort(v: number, f: ValueFormat): string {
  if (f === 'usdk' || f === 'home' || (f === 'usd' && Math.abs(v) >= 10_000)) {
    const a = Math.abs(v), s = v < 0 ? '-' : '';
    if (a >= 1_000_000) return `${s}$${round1(a / 1_000_000)}M`;
    if (a >= 1_000) return `${s}$${Math.round(a / 1_000)}k`;
    return `${s}$${Math.round(a)}`;
  }
  return fmtFull(v, f);
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** "Nice" tick values covering [min, max] (always including 0 when the data spans it or starts at it). */
export function niceTicks(min: number, max: number, count = 4): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0];
  if (min === max) { max = min === 0 ? 1 : min + Math.abs(min); if (min > 0) min = 0; }
  const raw = (max - min) / Math.max(1, count);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)!;
  const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step;
  const out: number[] = [];
  for (let t = lo; t <= hi + step / 2; t += step) out.push(Number(t.toPrecision(12)));
  return out;
}

/** Which of n x positions get a label: every k-th, ending on the last, at most `max` labels. */
export function labelEvery(n: number, max: number): (i: number) => boolean {
  const k = Math.max(1, Math.ceil(n / Math.max(1, max)));
  return (i) => (n - 1 - i) % k === 0;
}

/** Label for an x value: a year as is, a month as "Jun 2024". */
export function xLabel(x: number | string): string {
  if (typeof x === 'number' || !/^\d{4}-\d{2}$/.test(x)) return String(x);
  const [y, m] = x.split('-').map(Number);
  return `${'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[m - 1]} ${y}`;
}

interface Frame { W: number; H: number; L: number; R: number; T: number; B: number }
const yScale = (ticks: number[], f: Frame) => {
  const lo = ticks[0], hi = ticks.at(-1)!;
  return (v: number) => f.T + (1 - (v - lo) / (hi - lo || 1)) * (f.H - f.T - f.B);
};
const grid = (ticks: number[], fmt: ValueFormat, y: (v: number) => number) =>
  ticks.map((t) => ({ y: y(t), label: fmtShort(t, fmt), zero: t === 0 }));

/** Vertical bars, one per x (usually a year). Bars rise from zero; negatives hang below it. */
export function barGeometry(points: Point[], fmt: ValueFormat = 'num', opts: { width?: number; height?: number; maxLabels?: number } = {}) {
  const f: Frame = { W: opts.width ?? 640, H: opts.height ?? 240, L: 48, R: 8, T: 10, B: 26 };
  const vals = points.map((p) => p.v).filter((v): v is number => v !== null);
  const ticks = niceTicks(Math.min(0, ...vals), Math.max(0, ...vals));
  const y = yScale(ticks, f);
  const band = (f.W - f.L - f.R) / Math.max(1, points.length);
  const gap = Math.min(4, band * 0.25);
  const show = labelEvery(points.length, opts.maxLabels ?? 8);
  return {
    viewBox: `0 0 ${f.W} ${f.H}`, W: f.W, H: f.H, L: f.L, R: f.R,
    grid: grid(ticks, fmt, y),
    bars: points.map((p, i) => {
      const v = p.v ?? 0, top = y(Math.max(0, v)), bottom = y(Math.min(0, v));
      return {
        x: f.L + i * band + gap / 2, w: Math.max(1, band - gap), y: top, h: Math.max(p.v === null ? 0 : 1, bottom - top),
        flag: p.flag, missing: p.v === null,
        title: `${xLabel(p.x)}: ${fmtFull(p.v, fmt)}${p.flag ? ` (${p.flag})` : ''}${p.note ? `. ${p.note}` : ''}`,
        tick: show(i) ? { x: f.L + i * band + band / 2, label: xLabel(p.x) } : null,
      };
    }),
    tickY: f.H - 8,
  };
}

/** Months since year 0 for "2024-06", so months sit at their calendar distance. */
const monthIndex = (key: string) => Number(key.slice(0, 4)) * 12 + Number(key.slice(5));

/** How many line styles there are (charts.css `.s1` to `.s8`): from the sixth on a color repeats, so only dashed lines go there. */
const SLOTS = 5, DASHED_SLOTS = 8;

/**
 * One or more lines over shared x positions (years or months). Null values break the line. `monthly` is for a series of
 * many years by month: months at their calendar distance, a missing month breaks the line, a label every fifth January,
 * and no mark on each point.
 */
export function lineGeometry(series: Series[], fmt: ValueFormat = 'num', opts: { width?: number; height?: number; maxLabels?: number; zero?: boolean; numericTime?: boolean; monthly?: boolean } = {}) {
  const f: Frame = { W: opts.width ?? 640, H: opts.height ?? 240, L: 52, R: 18, T: 10, B: 26 };
  const xs = [...new Set(series.flatMap((s) => s.points.map((p) => String(p.x))))].sort();
  const vals = series.flatMap((s) => s.points.map((p) => p.v)).filter((v): v is number => v !== null);
  const lo = Math.min(...vals), hi = Math.max(...vals);
  const ticks = niceTicks(opts.zero === false ? lo : Math.min(0, lo), hi);
  const y = yScale(ticks, f);
  const numeric = opts.numericTime && xs.every((key) => Number.isFinite(Number(key)));
  const place = opts.monthly ? monthIndex : numeric ? Number : (key: string) => xs.indexOf(key);
  const first = xs.length ? place(xs[0]) : 0;
  const span = xs.length ? place(xs.at(-1)!) - first : 0;
  const x = (key: string) => f.L + (span > 0 ? (place(key) - first) / span : 0.5) * (f.W - f.L - f.R);
  const every = labelEvery(xs.length, opts.maxLabels ?? 7);
  const show = (key: string, i: number) => (opts.monthly ? key.endsWith('-01') && Number(key.slice(0, 4)) % 5 === 0 : every(i));
  const label = (key: string) => (opts.monthly ? key.slice(0, 4) : xLabel(/^\d+$/.test(key) ? Number(key) : key));
  return {
    viewBox: `0 0 ${f.W} ${f.H}`, W: f.W, H: f.H, L: f.L, R: f.R,
    grid: grid(ticks, fmt, y),
    ticks: xs.map((k, i) => (show(k, i) ? { x: x(k), label: label(k) } : null)).filter((t) => t !== null),
    tickY: f.H - 8,
    lines: series.map((s, si) => {
      let d = '', pen = false, before = 0;
      const pts = [...s.points].sort((a, b) => String(a.x).localeCompare(String(b.x)));
      for (const p of pts) {
        if (p.v === null) { pen = false; continue; }
        const at = place(String(p.x));
        if (opts.monthly && at - before > 1) pen = false;
        d += `${pen ? 'L' : 'M'}${x(String(p.x)).toFixed(1)},${y(p.v).toFixed(1)}`;
        pen = true;
        before = at;
      }
      const last = [...pts].reverse().find((p) => p.v !== null);
      return {
        name: s.name, slot: (si % (opts.monthly ? DASHED_SLOTS : SLOTS)) + 1, highlight: !!s.highlight, d,
        marks: opts.monthly ? [] : pts.filter((p) => p.v !== null).map((p) => ({
          cx: x(String(p.x)), cy: y(p.v!), flag: p.flag,
          title: `${s.name}, ${xLabel(p.x)}: ${fmtFull(p.v, fmt)}${p.flag ? ` (${p.flag})` : ''}${p.note ? `. ${p.note}` : ''}`,
        })),
        end: last ? { x: x(String(last.x)), y: y(last.v!) } : null,
      };
    }),
  };
}

/** The rows a long monthly series shows as a table: each December, and the latest month of each line. */
export function yearlyRows(series: Series[]): string[] {
  const months = [...new Set(series.flatMap((s) => s.points.map((p) => String(p.x))))].sort();
  const latest = new Set(series.map((s) => String(s.points.at(-1)?.x)));
  return months.filter((m) => m.endsWith('-12') || latest.has(m));
}

/** A tiny trend line for a stat tile: no axes, the last point marked. */
export function sparkGeometry(points: Point[], opts: { width?: number; height?: number } = {}) {
  const W = opts.width ?? 120, H = opts.height ?? 32, pad = 3;
  const populated = points.flatMap((p, i) => p.v === null ? [] : [{ point: p, i, v: p.v }]);
  if (populated.length < 2) return null;
  const first = populated[0];
  const last = populated[populated.length - 1];
  const lo = Math.min(...populated.map((p) => p.v)), hi = Math.max(...populated.map((p) => p.v));
  const x = (i: number) => pad + (i - first.i) / (last.i - first.i) * (W - 2 * pad);
  const y = (v: number) => pad + (1 - (v - lo) / (hi - lo || 1)) * (H - 2 * pad);
  const d = populated.map((p, i) => {
    const previous = populated[i - 1];
    const command = previous && previous.i + 1 === p.i ? 'L' : 'M';
    return `${command}${x(p.i).toFixed(1)},${y(p.v).toFixed(1)}`;
  }).join('');
  return { viewBox: `0 0 ${W} ${H}`, W, H, d, end: { x: x(last.i), y: y(last.v) }, first: first.point, last: last.point };
}

/** Horizontal bars for comparing labelled rows; sorted by the caller. Handles negatives with a zero line. */
export function hbarGeometry(rows: Row[], fmt: ValueFormat = 'num', opts: { width?: number; labelWidth?: number; rowHeight?: number; top?: number } = {}) {
  const W = opts.width ?? 300, L = opts.labelWidth ?? 112, R = 62, rowH = opts.rowHeight ?? 26, T = opts.top ?? 4;
  const vals = rows.map((r) => r.v).filter((v): v is number => v !== null);
  const lo = Math.min(0, ...vals), hi = Math.max(0, ...vals, lo === 0 ? 1 : 0);
  const span = hi - lo || 1;
  const sx = (v: number) => L + ((v - lo) / span) * (W - L - R);
  const zero = sx(0);
  return {
    W, H: T + rows.length * rowH + 4, viewBox: `0 0 ${W} ${T + rows.length * rowH + 4}`, L, zero, hasNegative: lo < 0,
    rows: rows.map((r, i) => {
      const y = T + i * rowH, v = r.v ?? 0;
      const x0 = Math.min(sx(v), zero), w = Math.max(r.v === null ? 0 : 2, Math.abs(sx(v) - zero));
      return {
        label: r.label, highlight: !!r.highlight, flag: r.flag, missing: r.v === null,
        y, barY: y + 5, barH: rowH - 10, textY: y + rowH / 2 + 4, x: x0, w,
        valueX: v < 0 ? x0 - 6 : x0 + w + 6, valueAnchor: v < 0 ? 'end' : 'start', value: fmtFull(r.v, fmt),
        title: `${r.label}: ${fmtFull(r.v, fmt)}${r.flag ? ` (${r.flag})` : ''}${r.note ? `. ${r.note}` : ''}`,
      };
    }),
  };
}

/** The caption sentence explaining every flag used, e.g. "Dashed = imputed: filled in by the source ...". */
export function flagNote(flags: (Flag | undefined)[], mark: 'bar' | 'point' = 'bar'): string {
  const used = [...new Set(flags.filter((f): f is Flag => !!f))];
  if (!used.length) return '';
  const how = mark === 'bar' ? 'Dashed outline' : 'Hollow point';
  return used.map((f) => `${how} = ${f}: ${FLAG_NOTES[f]}.`).join(' ');
}
