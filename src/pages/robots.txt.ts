import type { APIRoute } from 'astro';
import { isIndexable } from '../lib/site/seo';

// Public builds (PUBLIC_INDEXABLE=1) allow crawling and point to the sitemap; previews block it.
export const GET: APIRoute = ({ site }) => {
  const base = import.meta.env.BASE_URL;
  const body = isIndexable
    ? `User-agent: *\nAllow: /\nSitemap: ${new URL(`${base}sitemap-index.xml`, site)}\n`
    : 'User-agent: *\nDisallow: /\n';
  return new Response(body, { headers: { 'Content-Type': 'text/plain' } });
};
