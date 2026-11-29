// The homepage "Why Madison County" pitch: words from src/content/pitch.yaml, figures computed from published data.
// Pure functions (no astro:content) so tests can import them.
import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'yaml';
import { z } from 'astro/zod';
import type { CompareRow } from './compare';

const Pitch = z.object({
  heading: z.string().min(1).max(60),
  intro: z.string().min(40).max(320),
  cta: z.object({ label: z.string().min(1).max(40), url: z.string().regex(/^https:\/\/\S+$/) }).strict(),
  note: z.string().min(20).max(240),
}).strict();
export type PitchCopy = z.infer<typeof Pitch>;

export function parsePitch(text: string): PitchCopy {
  const r = Pitch.safeParse(parse(text));
  if (!r.success) throw new Error(`src/content/pitch.yaml: ${r.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ')}`);
  return r.data;
}
export const PITCH: PitchCopy = parsePitch(fs.readFileSync(path.resolve(process.cwd(), 'src/content/pitch.yaml'), 'utf8'));

export interface Sale { date: string | null; price: number | null; total_acreage: number | null; acreage_complete: boolean; uncertain: boolean; flags: string[] }
export interface AcreBand { label: string; min: number; max: number; n: number; median: number | null }

const median = (v: number[]): number | null => {
  if (!v.length) return null;
  const s = [...v].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Sales usable for a price per acre: dated, priced, complete acreage, not flagged or uncertain. */
export const perAcreSales = (txs: Sale[]) =>
  txs.filter((t) => t.date && t.price && t.total_acreage && t.acreage_complete && !t.uncertain && !t.flags.length);

/** Median sale price per acre by parcel size. Prices include any buildings on the land. */
export function pricePerAcre(txs: Sale[]): AcreBand[] {
  const ok = perAcreSales(txs);
  return [
    { label: 'under 5 acres', min: 0, max: 5 },
    { label: '5 to 25 acres', min: 5, max: 25 },
    { label: '25 acres or more', min: 25, max: Infinity },
  ].map((b) => {
    const v = ok.filter((t) => t.total_acreage! >= b.min && t.total_acreage! < b.max).map((t) => t.price! / t.total_acreage!);
    return { ...b, n: v.length, median: median(v) };
  });
}

export interface ValueGap { focus: CompareRow; higher: CompareRow[]; lower: CompareRow[] }

/** Where the focus county's typical home value sits among its neighbors. */
export function valueGap(rows: CompareRow[], focus: string): ValueGap | null {
  const me = rows.find((r) => r.k === focus);
  if (!me) return null;
  return {
    focus: me,
    higher: rows.filter((r) => r.k !== focus && r.t.latest_value > me.t.latest_value),
    lower: rows.filter((r) => r.k !== focus && r.t.latest_value <= me.t.latest_value),
  };
}

/** 1-based rank of the focus county by 10-year % change in typical home value (1 = fastest), with the count. */
export function growthRank(rows: CompareRow[], focus: string): { rank: number; of: number; pct: number } | null {
  const me = rows.find((r) => r.k === focus);
  const pct = me?.t.change_10y?.pct;
  if (typeof pct !== 'number') return null;
  const ranked = rows.filter((r) => typeof r.t.change_10y?.pct === 'number');
  return { rank: 1 + ranked.filter((r) => r.t.change_10y.pct > pct).length, of: ranked.length, pct };
}

/** Round to the nearest $100 for display. */
export const usdRound = (n: number) => `$${(Math.round(n / 100) * 100).toLocaleString('en-US')}`;
