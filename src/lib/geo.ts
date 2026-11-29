import fs from 'node:fs';
import path from 'node:path';

export interface FC { type: 'FeatureCollection'; features: { type: 'Feature'; properties: Record<string, any>; geometry: any }[] }

let cache: FC | null = null;
export function parcelGeo(): FC | null {
  if (cache) return cache;
  const p = path.join(process.cwd(), 'data', 'published', 'parcels.geojson');
  if (!fs.existsSync(p)) return null;
  cache = JSON.parse(fs.readFileSync(p, 'utf8')) as FC;
  return cache;
}

export function subset(ids: Set<string>): FC {
  const g = parcelGeo();
  return { type: 'FeatureCollection', features: (g?.features ?? []).filter((f) => ids.has(f.properties.id)) };
}

/** Minimum join rate before a map is shown. Below this the table alone is authoritative. */
export const MAP_MIN_JOIN_RATE = 0.9;
