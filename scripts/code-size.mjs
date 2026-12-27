// Code size snapshot for docs/CODE-SIZE.md (#181). Counts non-blank lines by area straight from git history, so no
// history file is kept: one point per day (the last commit on main that day). Rewrites the block between the
// code-size markers in docs/CODE-SIZE.md. Run by the weekly data refresh (.github/workflows/refresh.yml).
// Needs full history (actions/checkout fetch-depth: 0).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

// First match wins. Generated data (data/published), lockfiles and images are not counted.
const AREAS = [
  ['Site code', /^(src\/(?!content\/)|astro\.config|tsconfig|vitest\.config|eslint\.config|knip\.json|package\.json)/],
  ['Content', /^(src\/content\/|data\/manual\/)/],
  ['Pipeline', /^pipeline\/(?!tests\/)/],
  ['Tests', /^(tests\/|pipeline\/tests\/)/],
  ['Scripts and CI', /^(scripts\/|\.github\/|\.claude\/)/],
  ['Docs', /\.md$/],
];
const COUNTED = /\.(ts|astro|mjs|js|py|css|ya?ml|md|sh|json)$/;
const SKIP = /^(data\/published\/|public\/)|package-lock\.json$/;
const FILE = 'docs/CODE-SIZE.md';
const START = '<!-- code-size:start -->';
const END = '<!-- code-size:end -->';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

export function areaOf(path) {
  if (SKIP.test(path) || !COUNTED.test(path)) return null;
  return AREAS.find(([, re]) => re.test(path))?.[0] ?? null;
}

// `git grep -c` output ("rev:path:count" per file) -> { area: { lines, files } }
export function tally(grepOutput) {
  const out = Object.fromEntries(AREAS.map(([a]) => [a, { lines: 0, files: 0 }]));
  for (const line of grepOutput.split('\n')) {
    const m = /^[^:]+:(.+):(\d+)$/.exec(line);
    const area = m && areaOf(m[1]);
    if (!area) continue;
    out[area].lines += Number(m[2]);
    out[area].files += 1;
  }
  return out;
}

function sizeAt(rev) {
  let text = '';
  try {
    text = git('grep', '-c', '-I', '-e', '[^[:space:]]', rev, '--');
  } catch (e) {
    if (e.status !== 1) throw e; // 1 = no matches
  }
  return tally(text);
}

// Last first-parent commit of each day on the given ref, oldest first.
function dailyCommits(ref) {
  const byDay = new Map();
  for (const line of git('log', '--first-parent', '--format=%H %cs', ref).trim().split('\n')) {
    const [sha, day] = line.split(' ');
    if (!byDay.has(day)) byDay.set(day, sha);
  }
  return [...byDay].reverse().map(([day, sha]) => ({ day, sha }));
}

const total = (size) => Object.values(size).reduce((s, a) => s + a.lines, 0);
const fmt = (n) => n.toLocaleString('en-US');
const signed = (n) => (n > 0 ? `+${fmt(n)}` : n < 0 ? `−${fmt(-n)}` : '0');

// points: [{ day, size }] oldest first. Returns the Markdown block, markers included.
export function render(points) {
  const now = points.at(-1);
  const weekAgo = [...points].reverse().find((p) => Date.parse(p.day) <= Date.parse(now.day) - 7 * 864e5) ?? points[0];
  const rows = AREAS.map(([a]) => `| ${a} | ${fmt(now.size[a].files)} | ${fmt(now.size[a].lines)} | ${signed(now.size[a].lines - weekAgo.size[a].lines)} |`);
  const files = Object.values(now.size).reduce((s, a) => s + a.files, 0);
  rows.push(`| **Total** | **${fmt(files)}** | **${fmt(total(now.size))}** | **${signed(total(now.size) - total(weekAgo.size))}** |`);
  const totals = points.map((p) => total(p.size));
  const top = Math.ceil((Math.max(...totals) * 1.1) / 1000) * 1000;
  return [
    START,
    `Non-blank lines in the repository on ${now.day}, by area, with the change since ${weekAgo.day}. Generated data`,
    '(`data/published/`), the lockfile and images are not counted. Updated weekly by `scripts/code-size.mjs`.',
    '',
    '| Area | Files | Lines | Last 7 days |',
    '|---|--:|--:|--:|',
    ...rows,
    '',
    '```mermaid',
    'xychart-beta',
    '  title "Total lines of code and docs, by day"',
    `  x-axis [${points.map((p) => `"${p.day.slice(5)}"`).join(', ')}]`,
    `  y-axis "Lines" 0 --> ${top}`,
    `  line [${totals.join(', ')}]`,
    '```',
    END,
  ].join('\n');
}

export function splice(doc, block) {
  const a = doc.indexOf(START);
  const b = doc.indexOf(END);
  if (a < 0 || b < a) throw new Error(`${FILE} needs ${START} and ${END}`);
  return doc.slice(0, a) + block + doc.slice(b + END.length);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const ref = process.env.CODE_SIZE_REF ?? 'HEAD';
  const points = dailyCommits(ref).map(({ day, sha }) => ({ day, size: sizeAt(sha) }));
  const doc = fs.readFileSync(FILE, 'utf8');
  const next = splice(doc, render(points));
  if (next !== doc) {
    fs.writeFileSync(FILE, next);
    console.log(`code-size: ${FILE} updated (${points.length} days, ${fmt(total(points.at(-1).size))} lines)`);
  } else {
    console.log(`code-size: ${FILE} already current`);
  }
}
