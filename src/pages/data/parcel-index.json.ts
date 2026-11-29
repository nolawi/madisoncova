import type { APIRoute } from 'astro';
import { load } from '../../lib/data';

// Compact per-parcel lookup: centroid, mapped acres, FEMA SFHA zones and share.
export const GET: APIRoute = () => {
  const p = load('parcels');
  return new Response(JSON.stringify(p?.parcels ?? {}), { headers: { 'Content-Type': 'application/json' } });
};
