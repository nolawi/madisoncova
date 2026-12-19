// Checks that the public site is up and serving the latest build (issue #111).
//
//   node scripts/check-live.mjs [--sha <commit>] [--out report.md]
//
// The site is LIVE_SITE_URL, or PUBLIC_SITE_URL. With --sha it first waits (LIVE_CHECK_WAIT_MS, default 15 minutes,
// polling every LIVE_CHECK_POLL_MS) until /build.txt, which the deploy writes, holds that commit: a Pages build that
// failed, or CNAME or DNS drift, never gets there. Then, once, every page in PAGES must answer 200 with what it should
// hold, robots.txt must not block crawlers, and on https the http address must redirect to https.
// Exits 1 on any failure; with --out the failures are also written as a markdown report for an issue.
import fs from 'node:fs';
import path from 'node:path';

const USER_AGENT = 'madisoncova-live-check/1.0 (+https://madisoncova.logcabinscout.com/)';
const TIMEOUT_MS = Number(process.env.LIVE_CHECK_TIMEOUT_MS || 20_000);
const WAIT_MS = Number(process.env.LIVE_CHECK_WAIT_MS ?? 15 * 60_000);
const POLL_MS = Number(process.env.LIVE_CHECK_POLL_MS ?? 20_000);

/** [path, what the body must contain]: the homepage, crawl files, a section page and the parcel lookup and its data. */
const PAGES = [
  ['', '<html'],
  ['sitemap-index.xml', '<sitemapindex'],
  ['robots.txt', 'User-agent'],
  ['sales/', '<html'],
  ['parcels/', 'parcel-form'],
  ['data/parcel-index.json', '{'],
];

const args = process.argv.slice(2);
const flag = (name) => { const i = args.indexOf(name); return i >= 0 ? args.splice(i, 2)[1] : null; };
const out = flag('--out');
const sha = flag('--sha');
const site = (process.env.LIVE_SITE_URL || process.env.PUBLIC_SITE_URL || '').replace(/\/?$/, '/');
if (site === '/') { console.error('Set LIVE_SITE_URL or PUBLIC_SITE_URL.'); process.exit(2); }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** One GET: { status, body, location } or { error }. Never throws. */
async function get(url, redirect = 'follow') {
  try {
    const res = await fetch(url, { redirect, headers: { 'user-agent': USER_AGENT }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    return { status: res.status, body: await res.text(), location: res.headers.get('location') };
  } catch (e) {
    return { error: `${e?.cause?.code || e?.name || 'ERROR'}: ${e?.cause?.message || e?.message || e}` };
  }
}
const describe = (r) => r.error ?? `HTTP ${r.status}`;

const failures = [];

if (sha) {
  // A query string per request gets past the Pages CDN cache (it keys on the full URL).
  const until = Date.now() + WAIT_MS;
  let seen;
  for (;;) {
    const r = await get(`${site}build.txt?t=${Date.now()}`);
    seen = r.status === 200 ? r.body.trim() : describe(r);
    if (seen === sha) { console.log(`Live site serves build ${sha.slice(0, 7)}.`); break; }
    if (Date.now() >= until) {
      failures.push([`${site}build.txt`, `still not build ${sha.slice(0, 7)} after ${Math.round(WAIT_MS / 60_000)} min (last: ${seen.slice(0, 80)})`]);
      break;
    }
    console.log(`Waiting for build ${sha.slice(0, 7)} (now: ${seen.slice(0, 40)})...`);
    await sleep(POLL_MS);
  }
}

for (const [p, needle] of PAGES) {
  const url = site + p;
  const r = await get(url);
  if (r.status !== 200) failures.push([url, describe(r)]);
  else if (!r.body.includes(needle)) failures.push([url, `HTTP 200 but no \`${needle}\` in the response`]);
  else if (p === 'robots.txt' && /^Disallow:\s*\/\s*$/m.test(r.body)) failures.push([url, 'blocks all crawlers (`Disallow: /`)']);
}

if (site.startsWith('https://')) {
  const url = site.replace(/^https:/, 'http:');
  const r = await get(url, 'manual');
  const ok = [301, 302, 307, 308].includes(r.status) && (r.location ?? '').startsWith('https://');
  if (!ok) failures.push([url, r.error ?? `HTTP ${r.status}${r.location ? ` to ${r.location}` : ''}, not a redirect to https`]);
}

const checked = PAGES.length + (sha ? 1 : 0) + (site.startsWith('https://') ? 1 : 0);
console.log(`Checked ${checked} things on ${site}: ${failures.length} failed.`);
for (const [url, why] of failures) console.log(`  FAILED ${url}: ${why}`);

if (out) {
  if (failures.length) {
    const report = [
      `The live site check (\`scripts/check-live.mjs\`, #111) found ${failures.length} problem${failures.length === 1 ? '' : 's'} on ${site}.`,
      '', '| URL | Result |', '|---|---|',
      ...failures.map(([url, why]) => `| ${url} | ${why} |`),
      '', 'Check the latest "Deploy public site" run and the Pages settings (custom domain, HTTPS). '
        + 'This issue is updated by each weekly run and closed when a run passes.',
    ].join('\n') + '\n';
    fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
    fs.writeFileSync(out, report);
  } else if (fs.existsSync(out)) fs.rmSync(out);
}
process.exit(failures.length ? 1 : 0);
