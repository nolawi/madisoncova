// Run after the public deployment branch is pushed. Only submit sitemap URLs.
import fs from 'node:fs';
import path from 'node:path';

const temp = process.argv[2];
const origin = new URL(process.env.PUBLIC_SITE_URL);
const key = process.env.INDEXNOW_KEY;
const read = (file) => fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
const previous = process.env.INDEXNOW_RESUBMIT === 'true' ? '' : read(path.join(temp, 'indexnow-previous-sitemap.xml'));
const changed = new Set(read(path.join(temp, 'indexnow-changed.txt')).split('\n'));
const locs = (xml) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
const currentUrls = new Set(locs(read('dist/sitemap-0.xml')));
const previousUrls = new Set(locs(previous));
const pending = [...new Set([...currentUrls, ...previousUrls])].filter((href) => {
  const url = new URL(href);
  return url.origin === origin.origin && (currentUrls.has(href) !== previousUrls.has(href) || changed.has(url.pathname.slice(1) + 'index.html'));
});
if (pending.length === 0) {
  console.log('IndexNow: no changed sitemap URLs');
  process.exit(0);
}

const keyLocation = new URL(`/${key}.txt`, origin);
let liveKey = '';
for (let attempt = 0; attempt < 12; attempt++) {
  const response = await fetch(keyLocation, { signal: AbortSignal.timeout(10_000) }).catch(() => null);
  if (response?.ok) liveKey = (await response.text()).trim();
  if (liveKey === key) break;
  await new Promise((resolve) => setTimeout(resolve, 10_000));
}
if (liveKey !== key) throw new Error('IndexNow verification file is not live yet');
for (let i = 0; i < pending.length; i += 10_000) {
  const response = await fetch('https://api.indexnow.org/indexnow', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ host: origin.host, key, keyLocation: keyLocation.href, urlList: pending.slice(i, i + 10_000) }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`IndexNow returned HTTP ${response.status}`);
}
console.log(`IndexNow accepted ${pending.length} URL(s) for processing`);
