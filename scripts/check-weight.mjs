// Uncompressed local payload per route, including lazy JS chunks and their worker assets.
import fs from 'node:fs';
import path from 'node:path';

const dist = path.resolve(process.argv[2] || 'dist');
const origin = process.env.PUBLIC_SITE_URL || 'https://madison-va-watch.invalid';
const basePath = (process.env.PUBLIC_BASE_PATH || '/').replace(/\/?$/, '/');
const base = new URL(basePath, origin);
const limits = { html: 300_000, js: 2_100_000, css: 130_000, images: 450_000 };
const homeHtmlLimit = 85_000; // baseline 63 KB
const imageLimit = 250_000;
const problems = [];
const sizes = new Map();

function size(file) {
  if (!sizes.has(file)) sizes.set(file, fs.statSync(path.join(dist, file)).size);
  return sizes.get(file);
}

function localFile(reference, page) {
  if (!reference) return null;
  const url = new URL(reference, page);
  if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) return null;
  const file = decodeURIComponent(url.pathname.slice(base.pathname.length));
  return files.has(file) ? file : null;
}

function attributes(tag) {
  return Object.fromEntries([...tag.matchAll(/([^\s=<>"']+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)]
    .map(([, name, double, single, bare]) => [name.toLowerCase(), double ?? single ?? bare]));
}

const builtFiles = fs.readdirSync(dist, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => path.relative(dist, path.join(entry.parentPath, entry.name)));
const files = new Set(builtFiles);
for (const file of builtFiles) {
  if (/\.(?:avif|gif|ico|jpe?g|png|svg|webp)$/i.test(file) && size(file) > imageLimit) {
    problems.push(`${file}: ${size(file)} image bytes (limit ${imageLimit})`);
  }
}

for (const file of builtFiles.filter((name) => name.endsWith('.html'))) {
  const page = new URL(file, base);
  const html = fs.readFileSync(path.join(dist, file), 'utf8');
  const assets = { js: new Set(), css: new Set(), images: new Set() };
  function add(kind, reference, from = page) {
    const asset = localFile(reference, from);
    if (asset) assets[kind].add(asset);
  }

  // Skip embed data and code when looking for HTML resource elements.
  const markup = html.replace(/(<script\b[^>]*>)[\s\S]*?<\/script>/gi, '$1</script>');
  for (const [tag, kind] of markup.matchAll(/<(script|link|img|source)\b[^>]*>/gi)) {
    const attr = attributes(tag);
    if (kind === 'script') add('js', attr.src);
    if (kind === 'link' && attr.rel === 'modulepreload') add('js', attr.href);
    if (kind === 'link' && attr.rel === 'stylesheet') add('css', attr.href);
    if (kind === 'img') {
      if (!(Number(attr.width) > 0 && Number(attr.height) > 0)) {
        problems.push(`${file}: image ${attr.src || '(no src)'} needs width and height`);
      }
      add('images', attr.src);
    }
    if ((kind === 'img' || kind === 'source') && attr.srcset && !attr.srcset.startsWith('data:')) {
      for (const candidate of attr.srcset.split(',')) add('images', candidate.trim().split(/\s+/)[0]);
    }
  }

  // Vite emits quoted relative filenames for static imports, deferred imports and worker URLs.
  // Iterating a Set also visits the chunks discovered while traversing it.
  for (const script of assets.js) {
    const content = fs.readFileSync(path.join(dist, script), 'utf8');
    for (const [, reference] of content.matchAll(/["'`]((?:\.\.?\/|\/)[^"'\x60\s]+\.(?:m?js|css))["'`]/g)) {
      add(reference.endsWith('.css') ? 'css' : 'js', reference, new URL(script, base));
    }
  }

  const totals = { html: size(file) };
  for (const [kind, files] of Object.entries(assets)) {
    totals[kind] = [...files].reduce((sum, asset) => sum + size(asset), 0);
  }
  console.log(`${file}: ${Object.entries(totals).map(([kind, bytes]) => `${kind} ${bytes}`).join(', ')} bytes`);
  for (const [kind, bytes] of Object.entries(totals)) {
    const limit = kind === 'html' && file === 'index.html' ? homeHtmlLimit : limits[kind];
    if (bytes > limit) problems.push(`${file}: ${bytes} ${kind} bytes (limit ${limit})`);
  }
}

if (problems.length) {
  console.error(problems.join('\n'));
  process.exitCode = 1;
}
