// Weekly check of every external link (issue #112). Report-only: it never fails CI for a third-party outage.
//
//   node scripts/check-links.mjs [paths...] [--out report.md]
//
// Paths default to the built site and the hand-entered sources: dist src/content data/manual. URLs are read from
// <a href> in built .html files and from any http(s) URL in .yaml, .yml and .json files. Links to the site itself
// (PUBLIC_SITE_URL) are left to check:dist.
//
// Dead: HTTP 404 or 410, or a host that no longer resolves. Moved: a redirect that ends on another host.
// Both go in the report (written to --out only when there is something to report, so the workflow can open or
// update one issue). Anything else that fails (timeouts, 403, 5xx) is listed in the log as "could not check".
// Polite: one request at a time per host with a short pause, a plain user agent, HEAD first, then GET.
import fs from 'node:fs';
import path from 'node:path';

/** Hosts that refuse automated requests (Zillow answers bots with 403): only the URL's shape is checked. */
const BOT_BLOCKED = ['zillow.com'];
const USER_AGENT = 'madisoncova-link-check/1.0 (+https://madisoncova.logcabinscout.com/)';
const TIMEOUT_MS = Number(process.env.LINK_CHECK_TIMEOUT_MS || 20_000);
const PAUSE_MS = Number(process.env.LINK_CHECK_PAUSE_MS ?? 500);
const HOSTS_AT_ONCE = 6;

const args = process.argv.slice(2);
const outAt = args.indexOf('--out');
const out = outAt >= 0 ? args.splice(outAt, 2)[1] : null;
const roots = args.length ? args : ['dist', 'src/content', 'data/manual'];
const site = (process.env.PUBLIC_SITE_URL || '').replace(/\/$/, '');

const decode = (s) => s.replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"');
const bare = (host) => host.replace(/^www\./, '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Every file under the given paths (a path may be a file). */
function walk(p, acc = []) {
  if (!fs.existsSync(p)) return acc;
  if (fs.statSync(p).isFile()) { acc.push(p); return acc; }
  for (const e of fs.readdirSync(p, { withFileTypes: true })) walk(path.join(p, e.name), acc);
  return acc;
}

/** url -> files that link to it. */
const found = new Map();
for (const file of roots.flatMap((r) => walk(r))) {
  let text = /\.(html|ya?ml|json)$/.test(file) ? fs.readFileSync(file, 'utf8') : '';
  if (/\.ya?ml$/.test(file)) text = text.replace(/^\s*#.*$/gm, ''); // examples in comments are not links
  const urls = file.endsWith('.html')
    ? [...text.matchAll(/<a\b[^>]*?\shref="(https?:\/\/[^"]+)"/g)].map((m) => decode(m[1]))
    : [...text.matchAll(/https?:\/\/[^\s"'<>`)\]]+/g)].map((m) => m[0].replace(/[.,;:]+$/, ''));
  for (const url of urls) {
    if (site && (url === site || url.startsWith(site + '/'))) continue;
    if (!found.has(url)) found.set(url, new Set());
    found.get(url).add(file);
  }
}

/** One request; returns { status, finalUrl } or { error, code }. */
async function request(url, method) {
  try {
    const res = await fetch(url, { method, redirect: 'follow', headers: { 'user-agent': USER_AGENT }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    res.body?.cancel().catch(() => {});
    return { status: res.status, finalUrl: res.url || url };
  } catch (e) {
    const code = e?.cause?.code || e?.name || 'ERROR';
    return { error: String(e?.cause?.message || e?.message || e), code };
  }
}

/** Check one URL: kind is ok, dead, moved, unchecked (could not tell) or skipped (bot-blocked, shape only). */
async function check(url) {
  let parsed;
  try { parsed = new URL(url); } catch { return { kind: 'dead', detail: 'not a valid URL' }; }
  if (BOT_BLOCKED.some((h) => bare(parsed.hostname) === h || parsed.hostname.endsWith('.' + h))) {
    return parsed.protocol === 'https:' && parsed.pathname.length > 1
      ? { kind: 'skipped', detail: 'blocks automated requests; URL shape only' }
      : { kind: 'dead', detail: 'malformed URL for a host that blocks automated checks' };
  }
  let r = await request(url, 'HEAD');
  if (r.code === 'ENOTFOUND') return { kind: 'dead', detail: `host not found (${parsed.hostname})` };
  if (r.error || r.status >= 400) r = await request(url, 'GET');
  if (r.code === 'ENOTFOUND') return { kind: 'dead', detail: `host not found (${parsed.hostname})` };
  if (r.error) return { kind: 'unchecked', detail: `${r.code}: ${r.error}` };
  if (r.status === 404 || r.status === 410) return { kind: 'dead', detail: `HTTP ${r.status}` };
  if (r.status >= 400) return { kind: 'unchecked', detail: `HTTP ${r.status}` };
  const to = new URL(r.finalUrl);
  if (bare(to.hostname) !== bare(parsed.hostname)) return { kind: 'moved', detail: `redirects to ${r.finalUrl}` };
  return { kind: 'ok' };
}

// One queue per host, a few hosts at a time.
const byHost = new Map();
for (const url of found.keys()) {
  let host;
  try { host = new URL(url).hostname; } catch { host = ''; }
  if (!byHost.has(host)) byHost.set(host, []);
  byHost.get(host).push(url);
}
const results = new Map();
const queues = [...byHost.values()];
async function worker() {
  for (let q = queues.shift(); q; q = queues.shift()) {
    for (const [i, url] of q.entries()) {
      if (i) await sleep(PAUSE_MS);
      results.set(url, await check(url));
    }
  }
}
await Promise.all(Array.from({ length: HOSTS_AT_ONCE }, worker));

const list = (kind) => [...results].filter(([, r]) => r.kind === kind).sort(([a], [b]) => a.localeCompare(b));
const where = (url) => [...found.get(url)].sort().map((f) => `\`${f}\``).join(', ');
const dead = list('dead'), moved = list('moved'), unchecked = list('unchecked');

console.log(`Checked ${results.size} external links on ${byHost.size} hosts: ${dead.length} dead, ${moved.length} moved to another host, `
  + `${unchecked.length} could not be checked, ${list('skipped').length} checked by shape only.`);
for (const [url, r] of [...dead, ...moved]) console.log(`  ${r.kind.toUpperCase()} ${url}: ${r.detail}`);
for (const [url, r] of unchecked) console.log(`  could not check ${url}: ${r.detail}`);

if (out) {
  if (dead.length || moved.length) {
    const rows = (items) => items.map(([url, r]) => `| ${url} | ${r.detail} | ${where(url)} |`).join('\n');
    const report = [
      `The weekly link check (\`scripts/check-links.mjs\`, #112) found ${dead.length} dead link${dead.length === 1 ? '' : 's'}`
        + ` and ${moved.length} that moved to another host, out of ${results.size} external links.`,
      ...(dead.length ? ['', '## Dead (404, 410 or host not found)', '', '| Link | Result | Found in |', '|---|---|---|', rows(dead)] : []),
      ...(moved.length ? ['', '## Moved to another host', '', '| Link | Result | Found in |', '|---|---|---|', rows(moved)] : []),
      '', 'Fix the link in the file named, or replace it with the official page it moved to. This issue is updated by each weekly run and closed when a run finds nothing.',
      ...(unchecked.length ? ['', `${unchecked.length} other link${unchecked.length === 1 ? '' : 's'} could not be checked (timeouts, 403 or 5xx); see the run log.`] : []),
    ].join('\n') + '\n';
    fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
    fs.writeFileSync(out, report);
  } else if (fs.existsSync(out)) fs.rmSync(out);
}
