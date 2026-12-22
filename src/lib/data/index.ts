// Build-time data: published snapshots (data/published), hand-kept data (data/manual), pipeline config and refresh status.
// Pages and components read data only through this module.
import { z } from 'astro/zod';
import { readJson, readText, readYaml } from './files';
import { DATASETS, type Dataset, type DatasetName } from './schemas';

export type { Dataset };


const cache = new Map<string, unknown>();

/** A published snapshot, validated against its schema, or null when it has not been built yet. */
export function load<N extends DatasetName>(name: N): Dataset<N> | null {
  if (!cache.has(name)) cache.set(name, readJson(`data/published/${name}.json`, DATASETS[name]));
  return cache.get(name) as Dataset<N> | null;
}

/** A published GeoJSON file as text, or null when absent (served unchanged at /data/<name>.geojson). */
export const geojsonText = (name: string) => readText(`data/published/${name}.geojson`);

interface Feature { type: 'Feature'; properties: Record<string, any>; geometry: any }
const FeatureCollection = z.object({ type: z.literal('FeatureCollection'), features: z.array(z.object({ type: z.literal('Feature'), properties: z.record(z.string(), z.any()), geometry: z.any() })) });

/** A published GeoJSON FeatureCollection, or null when absent. */
export function loadGeo(name: string): { type: 'FeatureCollection'; features: Feature[] } | null {
  const key = `geo:${name}`;
  if (!cache.has(key)) cache.set(key, readJson(`data/published/${name}.geojson`, FeatureCollection));
  return cache.get(key) as { type: 'FeatureCollection'; features: Feature[] } | null;
}

const PipelineSource = z.object({ title: z.string(), url: z.string().optional(), landing_page: z.string().optional(), reuse_status: z.string().optional(), cadence: z.string().optional() }).loose();
const RegionCounty = z.object({ name: z.string(), short: z.string(), role: z.enum(['home', 'edge']), zips: z.array(z.string()), town: z.string().optional(), places: z.record(z.string(), z.string()).optional(), parcels: z.string().nullable(),
  side: z.enum(['north', 'south', 'east', 'west']).optional(), offices: z.string().optional(), health: z.string().optional() }).loose();
const PipelineConfig = z.object({
  region: z.object({ home: z.string(), counties: z.record(z.string(), RegionCounty) })
    .refine((r) => r.counties[r.home]?.role === 'home', { message: 'region.home must name a county with role: home' }),
  sources: z.record(z.string(), PipelineSource),
}).loose();

/** pipeline/sources.yaml: the counties the site covers (`region`) and every source the pipeline reads. */
export const pipelineConfig = () => readYaml('pipeline/sources.yaml', PipelineConfig);

export type RegionCounty = z.infer<typeof RegionCounty> & { fips: string };

/** Every county in the region, home first, each with its 5-digit FIPS. */
export function regionCounties(): RegionCounty[] {
  const { home, counties } = pipelineConfig().region;
  return Object.entries(counties).map(([fips, c]) => ({ ...c, fips })).sort((a, b) => Number(b.fips === home) - Number(a.fips === home));
}

/** Every focus ZIP over the county line with the place visitors know it by ("Sperryville"), in sources.yaml order. */
export const edgeZips = () => regionCounties().filter((c) => c.role === 'edge')
  .flatMap((c) => c.zips.map((zip) => ({ zip, place: c.places?.[zip] ?? c.short, county: c })));

/** The county the site is about (Madison). Pages for ZIPs, Census and sales cover only this county. */
export const homeCounty = (): RegionCounty => regionCounties()[0];

const home = homeCounty();
/** The home county and its focus ZIP as the datasets key them. Use these instead of typing the codes into code. */
export const HOME = {
  /** 5-digit county FIPS (permits, Census places). */
  fips: home.fips,
  /** The same FIPS as the Zillow files write it, e.g. 51-113 (market_county, tax rates). */
  marketKey: `${home.fips.slice(0, 2)}-${home.fips.slice(2)}`,
  zip: home.zips[0],
  /** The focus ZIP's Census key (census `geos`). */
  zcta: `zcta-${home.zips[0]}`,
} as const;

const Status = z.record(z.string(), z.object({ last_checked: z.string().optional(), last_success: z.string().optional(), stale: z.boolean().optional(), last_error: z.string().optional(), data_through: z.string().optional() }).loose());

/** Refresh status from .cache/state (present in CI refresh builds, absent in plain clones). Never fails the build. */
export function readStatus(): z.infer<typeof Status> {
  const dir = process.env.MVW_CACHE || '.cache';
  try { return readJson(`${dir}/state/status.json`, Status) ?? {}; } catch { return {}; }
}
