// Build-time SEO check on dist/. Run after `npm run build` with the same PUBLIC_* env as the build.
// Fails on: missing/duplicate titles or descriptions, description length outside 70-160 characters,
// canonical not on the public origin, missing social tags, invalid JSON-LD, breadcrumb mismatch,
// an indexable page missing from the sitemap, noindex/robots blocking on a public build, or the homepage or
// parcel page title losing its search phrase, or the land for sale list without its JSON-LD or sitemap date.
import fs from 'node:fs';
import path from 'node:path';

const DIST = process.argv[2] || 'dist';
const site = (process.env.PUBLIC_SITE_URL || 'https://madison-va-watch.invalid').replace(/\/$/, '');
const basePath = process.env.PUBLIC_BASE_PATH || '/';
const origin = site + basePath;
const indexable = process.env.PUBLIC_INDEXABLE === '1';
const errors = [];
const err = (f, m) => errors.push(`${f}: ${m}`);

const files = [];
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith('.html')) files.push(p); } })(DIST);

const attr = (html, re) => html.match(re)?.[1]?.replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"');
const titles = new Map(), descs = new Map(), pages = new Map();
for (const f of files) {
  const rel = path.relative(DIST, f);
  const html = fs.readFileSync(f, 'utf8');
  if (/http-equiv="refresh"/.test(html)) continue; // redirect stubs
  const title = attr(html, /<title>([^<]*)<\/title>/);
  const desc = attr(html, /<meta name="description" content="([^"]*)"/);
  const canonical = attr(html, /<link rel="canonical" href="([^"]*)"/);
  if (!title) err(rel, 'missing <title>'); else { if (titles.has(title)) err(rel, `duplicate title (also ${titles.get(title)})`); titles.set(title, rel); if (title.length > 110) err(rel, `title is ${title.length} chars`); }
  if (!desc) err(rel, 'missing meta description'); else {
    if (descs.has(desc)) err(rel, `duplicate description (also ${descs.get(desc)})`); descs.set(desc, rel);
    if (desc.length < 70 || desc.length > 160) err(rel, `description is ${desc.length} chars (want 70-160)`);
  }
  const url = new URL(rel.split(path.sep).join('/').replace(/(^|\/)index\.html$/, '$1'), origin).href;
  if (canonical !== url) err(rel, `canonical should be ${url}, got ${canonical || 'none'}`);
  const body = html.replace(/<(?:script|style|template|svg)\b[^>]*>[\s\S]*?<\/(?:script|style|template|svg)>/gi, '');
  const links = new Set();
  for (const match of body.matchAll(/<a\b[^>]*?\shref="([^"]*)"/gi)) {
    if (!match[1] || match[1].startsWith('#')) continue;
    const target = new URL(match[1], url);
    target.hash = '';
    target.search = '';
    if (target.href.startsWith(origin)) links.add(target.href.replace(/\/index\.html$/, '/'));
  }
  pages.set(url, links);
  for (const p of ['og:title', 'og:description', 'og:url', 'og:image', 'og:image:alt', 'og:site_name']) if (!html.includes(`property="${p}"`)) err(rel, `missing ${p}`);
  if (!html.includes('name="twitter:card" content="summary_large_image"')) err(rel, 'missing twitter:card');
  const img = attr(html, /property="og:image" content="([^"]*)"/);
  if (img && !img.startsWith(origin)) err(rel, `og:image ${img} not on ${origin}`);
  if (img && !fs.existsSync(path.join(DIST, img.slice(origin.length)))) err(rel, `og:image file missing: ${img}`);
  const noindex = /<meta name="robots" content="[^"]*noindex/.test(html);
  if (indexable && noindex) err(rel, 'noindex on a public build');
  if (!indexable && !noindex) err(rel, 'preview build without noindex');
  // JSON-LD
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  if (!blocks.length) err(rel, 'no JSON-LD');
  for (const b of blocks) {
    let data;
    try { data = JSON.parse(b); } catch (e) { err(rel, `JSON-LD does not parse: ${e.message}`); continue; }
    const graph = data['@graph'] ?? [data];
    if (data['@context'] !== 'https://schema.org') err(rel, 'JSON-LD @context is not https://schema.org');
    for (const n of graph) {
      if (!n['@type']) err(rel, 'JSON-LD node without @type');
      if (/"@type":"(AggregateRating|Rating|Offer|AggregateOffer|Review)"|"(aggregateRating|offers|review|reviews)":/.test(JSON.stringify(n))) err(rel, `JSON-LD ${n['@type']} contains ratings/offers/reviews`);
      for (const u of JSON.stringify(n).match(/"(?:url|item|@id)":"([^"]+)"/g) ?? []) {
        const v = u.split('":"')[1].slice(0, -1);
        if (!/^https:\/\//.test(v) && indexable) err(rel, `JSON-LD URL not absolute https: ${v}`);
      }
    }
    const crumbs = graph.find((n) => n['@type'] === 'BreadcrumbList');
    const visible = (html.match(/<nav class="crumbs"[\s\S]*?<\/nav>/)?.[0].match(/<li>/g) ?? []).length;
    if (crumbs && crumbs.itemListElement.length !== visible) err(rel, `breadcrumb JSON-LD has ${crumbs.itemListElement.length} items, page shows ${visible}`);
    if (!crumbs && visible) err(rel, 'visible breadcrumbs without BreadcrumbList');
    if (crumbs && canonical && crumbs.itemListElement.at(-1).item !== canonical) err(rel, 'last breadcrumb is not the canonical URL');
  }
  // Land for sale (#223): a page that shows lot cards carries an ItemList of RealEstateListing with name, url and place.
  if (rel === path.join('parcels', 'index.html') && /class="lot-card/.test(html)) {
    const nodes = blocks.flatMap((b) => { try { const d = JSON.parse(b); return d['@graph'] ?? [d]; } catch { return []; } });
    const list = nodes.find((n) => n['@type'] === 'ItemList' && n.itemListElement?.some((e) => e.item?.['@type'] === 'RealEstateListing'));
    const cards = (html.match(/<li [^>]*id="lot-\d+"/g) ?? []).length;
    if (!list) err(rel, 'shows land for sale but has no ItemList of RealEstateListing in its JSON-LD');
    else {
      if (list.itemListElement.length !== cards) err(rel, `land for sale JSON-LD lists ${list.itemListElement.length} lots, page shows ${cards}`);
      for (const e of list.itemListElement) {
        const x = e.item ?? {};
        if (!x.name || !x.url || !x.about?.address) err(rel, `land for sale JSON-LD lot ${e.position} lacks name, url or address`);
        if (!x.about?.additionalProperty?.some((pv) => pv.name === 'List price' && pv.value > 0)) err(rel, `land for sale JSON-LD lot ${e.position} lacks a list price`);
      }
    }
  }
  if ((html.match(/<h1[\s>]/g) ?? []).length !== 1) err(rel, 'page needs exactly one <h1>');
  // Search phrases (docs/CONTENT.md): the homepage and the land for sale page keep their target words in the title.
  const want = { 'index.html': ['Madison County', 'real estate', 'land for sale'], [path.join('parcels', 'index.html')]: ['Madison County', 'land for sale'] }[rel];
  for (const w of want ?? []) if (title && !title.toLowerCase().includes(w.toLowerCase())) err(rel, `title should contain "${w}" (docs/CONTENT.md, search phrases)`);
}

// Sitemap and robots.
const sm = fs.existsSync(path.join(DIST, 'sitemap-0.xml')) ? fs.readFileSync(path.join(DIST, 'sitemap-0.xml'), 'utf8') : '';
const locs = new Set([...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]));
if (!sm) err('sitemap-0.xml', 'missing');
for (const url of pages.keys()) if (!locs.has(url)) err('sitemap-0.xml', `missing ${url}`);
if (sm && !new RegExp(`<loc>${origin}parcels/</loc><lastmod>\\d{4}-\\d{2}-\\d{2}`).test(sm)) err('sitemap-0.xml', 'parcels/ has no <lastmod> from land-for-sale.yaml');
const reached = new Set([origin]);
for (const url of reached) {
  for (const link of pages.get(url) ?? []) {
    if (pages.has(link)) reached.add(link);
  }
}
for (const url of locs) {
  if (!pages.has(url)) err('sitemap-0.xml', `${url} has no indexable page in the build`);
  else if (!reached.has(url)) err('sitemap-0.xml', `${url} is unreachable by following links from the homepage`);
}
const robots = fs.readFileSync(path.join(DIST, 'robots.txt'), 'utf8');
if (indexable && !robots.includes(`Sitemap: ${origin}sitemap-index.xml`)) err('robots.txt', 'does not point to the sitemap on the public origin');
if (indexable && /Disallow: \/\s*$/m.test(robots)) err('robots.txt', 'blocks crawling on a public build');
const cname = path.join(DIST, 'CNAME');
if (fs.existsSync(cname) && basePath === '/' && `https://${fs.readFileSync(cname, 'utf8').trim()}` !== site) err('CNAME', `does not match ${site}`);

if (errors.length) { console.error(`check-seo: ${errors.length} problem(s)\n  ` + errors.join('\n  ')); process.exit(1); }
console.log(`check-seo: ${files.length} pages ok on ${origin} (${indexable ? 'public' : 'preview'} build)`);
