// Build-time check of the pages in dist/ (issue #118). Run after `npm run build`, next to check:seo.
// Fails on:
//  - an internal link or #anchor that does not resolve to a built page, file or element id;
//  - NaN, undefined, null, Infinity or a "$NaN"-style broken figure in the visible text;
//  - a dollar figure rendered as "$0" in the text (chart axes are left alone);
//  - a share ("NN% of ...") below 0 or above 100.
import fs from 'node:fs';
import path from 'node:path';

const DIST = process.argv[2] || 'dist';
const site = (process.env.PUBLIC_SITE_URL || 'https://madison-va-watch.invalid').replace(/\/$/, '');
const basePath = process.env.PUBLIC_BASE_PATH || '/';
const errors = [];
let links = 0, anchors = 0;
const err = (f, m) => errors.push(`${f}: ${m}`);

const files = [];
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith('.html')) files.push(p); } })(DIST);

const decode = (s) => s.replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;|&#160;/g, ' ');
const html = new Map(files.map((f) => [f, fs.readFileSync(f, 'utf8')]));
const idCache = new Map();
/** Element ids (and named anchors) in a built page. */
const ids = (f) => {
  if (!idCache.has(f)) idCache.set(f, new Set([...html.get(f).matchAll(/\s(?:id|name)="([^"]+)"/g)].map((m) => decode(m[1]))));
  return idCache.get(f);
};

/** The dist file a site path serves, or null. */
function target(p) {
  if (!p.startsWith(basePath)) return null;
  const rel = decodeURIComponent(p.slice(basePath.length));
  for (const c of [rel, path.join(rel, 'index.html'), `${rel}.html`]) {
    const full = path.join(DIST, c);
    if (fs.existsSync(full) && fs.statSync(full).isFile()) return full;
  }
  return null;
}

for (const f of files) {
  const rel = path.relative(DIST, f);
  const page = html.get(f);
  if (/http-equiv="refresh"/.test(page)) continue; // redirect stubs
  const self = '/' + path.relative(DIST, f).replace(/index\.html$/, '').replace(/\\/g, '/');

  // Links: <a href> only; scripts and stylesheets are the bundler's job.
  for (const m of page.matchAll(/<a\b[^>]*?\shref="([^"]*)"/g)) {
    let href = decode(m[1]);
    if (href.startsWith(site + '/')) href = href.slice(site.length);
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(href)) continue; // external, mailto:, tel:
    const [beforeHash, hash] = href.split('#');
    const pathPart = beforeHash.split('?')[0];
    const url = pathPart === '' ? self : pathPart.startsWith('/') ? pathPart : path.posix.join(self.endsWith('/') ? self : path.posix.dirname(self) + '/', pathPart);
    const file = pathPart === '' ? f : target(url.endsWith('/') || /\.[a-z0-9]+$/i.test(url) ? url : url + '/') ?? target(url);
    links++;
    if (!file) { err(rel, `link to ${href}: no built page at ${url}`); continue; }
    if (hash) anchors++;
    if (hash && file.endsWith('.html') && !ids(file).has(decodeURIComponent(hash))) err(rel, `link to ${href}: no id="${hash}" on ${path.relative(DIST, file)}`);
  }

  // Visible text: drop scripts, styles, templates and SVG (chart axes legitimately say $0), then tags.
  const text = decode(page.replace(/<(script|style|template|svg)\b[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ');
  const around = (i, n) => text.slice(Math.max(0, i - 40), i + n + 30).trim();
  for (const m of text.matchAll(/\$?\b(?:NaN|undefined|null|Infinity)\b/g)) err(rel, `"${m[0]}" in the text: …${around(m.index, m[0].length)}…`);
  for (const m of text.matchAll(/\$0(?![.,]?\d)/g)) err(rel, `"$0" in the text: …${around(m.index, 2)}…`);
  for (const m of text.matchAll(/(-?\d[\d,]*(?:\.\d+)?)% of\b/g)) {
    const v = Number(m[1].replace(/,/g, ''));
    if (v < 0 || v > 100) err(rel, `share ${m[1]}% outside 0-100: …${around(m.index, m[0].length)}…`);
  }
}

if (errors.length) { console.error(errors.join('\n')); console.error(`\ncheck-dist: ${errors.length} problem(s) in ${files.length} pages`); process.exit(1); }
console.log(`check-dist: ${files.length} pages, ${links} internal links (${anchors} with #anchors) and the figures in the text ok`);
