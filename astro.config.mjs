// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

// PUBLIC_SITE_URL is the canonical origin for a public deployment. Previews stay noindex.
const site = process.env.PUBLIC_SITE_URL || 'https://madison-va-watch.invalid';

export default defineConfig({
  site,
  base: process.env.PUBLIC_BASE_PATH || '/',
  trailingSlash: 'always',
  output: 'static',
  integrations: [sitemap()],
  build: { format: 'directory' },
});
