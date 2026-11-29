// Parcel outlines for the sales map.
import { loadGeo } from './data';

type FC = NonNullable<ReturnType<typeof loadGeo>>;

/** The parcel outlines with these map IDs. */
export function subset(ids: Set<string>): FC {
  return { type: 'FeatureCollection', features: (loadGeo('parcels')?.features ?? []).filter((f) => ids.has(f.properties.id)) };
}

/** Minimum join rate before a map is shown. Below this the table alone is authoritative. */
export const MAP_MIN_JOIN_RATE = 0.9;
