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

export default defineConfig({
  site,
  base,
  redirects,
  trailingSlash: 'always',
  output: 'static',
  // Redirect pages stay out of the sitemap.
  integrations: [sitemap({ filter: (page) => !/\/places\/[^/]+\/$/.test(new URL(page).pathname) })],
  build: { format: 'directory' },
});
