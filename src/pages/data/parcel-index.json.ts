import type { APIRoute } from 'astro';
import { readPublished } from '../../lib/data';

// Compact per-parcel lookup: centroid, mapped acres, FEMA SFHA zones and share.
export const GET: APIRoute = () => {
  const p = readPublished<any>('parcels');
  return new Response(JSON.stringify(p?.parcels ?? {}), { headers: { 'Content-Type': 'application/json' } });
};
