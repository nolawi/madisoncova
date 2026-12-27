import type { APIRoute } from 'astro';
import { load } from '../../lib/data';

// Compact per-parcel lookup: centroid, mapped acres, FEMA SFHA zones and share, and the percent of gentle slope (g).
export const GET: APIRoute = () => {
  const slope = load('slope')?.parcels ?? {};
  const index = Object.fromEntries(Object.entries(load('parcels')?.parcels ?? {}).map(([id, r]) => [id, { ...r, g: slope[id] }]));
  return new Response(JSON.stringify(index), { headers: { 'Content-Type': 'application/json' } });
};
