// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import fs from 'node:fs';

// PUBLIC_SITE_URL is the canonical origin for a public deployment. Previews stay noindex.
const site = process.env.PUBLIC_SITE_URL || 'https://madison-va-watch.invalid';
const base = process.env.PUBLIC_BASE_PATH || '/';

// Historic places no longer have their own pages (#40). Each old /places/<slug>/ URL becomes a small redirect page
// (meta refresh, noindex, canonical) to its entry on /places/. Remove these after mid-2027.
const places = JSON.parse(fs.readFileSync(new URL('./data/published/places.json', import.meta.url), 'utf8')).places;
const redirects = Object.fromEntries(places.filter((p) => p.type !== 'development' && !(p.collections ?? []).includes('wine')).map((p) => {
  const slug = p.id.replace(/^mcva-/, '');
  return [`/places/${slug}/`, `${base}places/#${slug}`];
}));
// New construction moved from the history pages to the permits page (#271).
redirects['/history/construction/'] = `${base}permits/`;
// Every county landmark is on the historic places page.
redirects['/history/landmarks/'] = `${base}places/`;

// Sitemap <lastmod> for the pages that carry the hand-entered land for sale list (#223): the day the list was last
// checked (`checked:` in src/content/land-for-sale.yaml), so a monthly refresh is picked up quickly.
const landChecked = fs.readFileSync(new URL('./src/content/land-for-sale.yaml', import.meta.url), 'utf8').match(/^checked: (\d{4}-\d{2}-\d{2})$/m)?.[1];
if (!landChecked) throw new Error('land-for-sale.yaml: no checked: date for the sitemap');
const landPages = new Set(['', 'parcels/'].map((p) => new URL(base + p, site).href));

export default defineConfig({
  site,
  base,
  redirects,
  trailingSlash: 'always',
  output: 'static',
  // Redirect pages stay out of the sitemap.
  integrations: [sitemap({
    filter: (page) => !/\/(places\/[^/]+|history\/(construction|landmarks))\/$/.test(new URL(page).pathname),
    serialize: (item) => (landPages.has(item.url) ? { ...item, lastmod: landChecked } : item),
  })],
  build: { format: 'directory' },
});
