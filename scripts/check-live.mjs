// Checks that the public site is up and serving the latest build.
//
//   node scripts/check-live.mjs [--sha <commit>] [--out report.md]
//
// The site is LIVE_SITE_URL, or PUBLIC_SITE_URL. With --sha it first waits (LIVE_CHECK_WAIT_MS, default 15 minutes,
// polling every LIVE_CHECK_POLL_MS) until /build.txt, which the deploy writes, holds that commit: a Pages build that
// failed, or CNAME or DNS drift, never gets there. Then, once, every page in PAGES must answer 200 with what it should
// hold, robots.txt must not block crawlers, and on https the http address must redirect to https.
// Without --sha (the weekly run) it also asks the maps' own servers for a street style, a street tile and a topo tile:
// when they stop answering, visitors silently get the simple map. A deploy skips this, since a deploy cannot cause it.
// Exits 1 on any failure; with --out the failures are also written as a markdown report for an issue.
import { flag, sleep, writeReport } from './lib/report.mjs';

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

/** The maps' servers (src/scripts/map-style.ts): the street styles, and a topo tile over Madison. */
const STYLES = (process.env.LIVE_CHECK_STYLES || 'https://tiles.openfreemap.org/styles/positron,https://tiles.openfreemap.org/styles/dark').split(',');
const TOPO_TILE = process.env.LIVE_CHECK_TOPO || 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/10/393/289';
const TILE = { z: 10, x: 289, y: 393 };

const args = process.argv.slice(2);
const out = flag(args, '--out');
const sha = flag(args, '--sha');
const site = (process.env.LIVE_SITE_URL || process.env.PUBLIC_SITE_URL || '').replace(/\/?$/, '/');
if (site === '/') { console.error('Set LIVE_SITE_URL or PUBLIC_SITE_URL.'); process.exit(2); }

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

/** Why a street style would not draw, or null: the style, its tile index and one tile over Madison must all answer. */
async function styleProblem(url) {
  const style = await get(url);
  if (style.status !== 200) return describe(style);
  try {
    const source = Object.values(JSON.parse(style.body).sources).find((s) => s.type === 'vector');
    if (!source) return 'the style lists no street tiles';
    let tiles = source.tiles;
    if (!tiles) {
      const index = await get(source.url);
      if (index.status !== 200) return `tile index ${source.url}: ${describe(index)}`;
      tiles = JSON.parse(index.body).tiles;
    }
    const tile = tiles[0].replace(/\{([zxy])\}/g, (_, k) => TILE[k]);
    const r = await get(tile);
    return r.status === 200 ? null : `tile ${tile}: ${describe(r)}`;
  } catch (e) {
    return `unreadable style: ${e.message}`;
  }
}

if (!sha) {
  for (const url of STYLES) {
    const why = await styleProblem(url);
    if (why) failures.push([url, `street map: ${why}`]);
  }
  const topo = await get(TOPO_TILE);
  if (topo.status !== 200) failures.push([TOPO_TILE, `topographic map: ${describe(topo)}`]);
}

const checked = PAGES.length + (sha ? 0 : STYLES.length + 1) + (sha ? 1 : 0) + (site.startsWith('https://') ? 1 : 0);
console.log(`Checked ${checked} things on ${site}: ${failures.length} failed.`);
for (const [url, why] of failures) console.log(`  FAILED ${url}: ${why}`);

if (out) {
  writeReport(out, failures.length ? [
    `The live site check (\`scripts/check-live.mjs\`, #111) found ${failures.length} problem${failures.length === 1 ? '' : 's'} on ${site}.`,
    '', '| URL | Result |', '|---|---|',
    ...failures.map(([url, why]) => `| ${url} | ${why} |`),
    '', 'Check the latest "Deploy public site" run and the Pages settings (custom domain, HTTPS). '
      + 'This issue is updated by each weekly run and closed when a run passes.',
  ] : null);
}
process.exit(failures.length ? 1 : 0);
