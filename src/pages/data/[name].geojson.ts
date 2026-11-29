import fs from 'node:fs';
import path from 'node:path';
import type { APIRoute } from 'astro';

export function getStaticPaths() {
  return ['parcels', 'flood', 'context']
    .filter((n) => fs.existsSync(path.join(process.cwd(), 'data', 'published', `${n}.geojson`)))
    .map((name) => ({ params: { name } }));
}

export const GET: APIRoute = ({ params }) =>
  new Response(fs.readFileSync(path.join(process.cwd(), 'data', 'published', `${params.name}.geojson`)), {
    headers: { 'Content-Type': 'application/geo+json' },
  });
