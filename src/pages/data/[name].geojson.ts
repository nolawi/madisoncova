import type { APIRoute } from 'astro';
import { geojsonText } from '../../lib/data';

export function getStaticPaths() {
  return ['parcels', 'flood', 'context', 'areas'].filter((n) => geojsonText(n) !== null).map((name) => ({ params: { name } }));
}

export const GET: APIRoute = ({ params }) =>
  new Response(geojsonText(params.name!), { headers: { 'Content-Type': 'application/geo+json' } });
