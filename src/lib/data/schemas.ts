// Schemas for every published dataset in data/published (written by the pipeline). They check the fields the site
// reads; extra fields pass through, so the pipeline can add detail without a site change. A malformed refresh
// fails the build here, naming the file and the field.
import { z } from 'astro/zod';

const num = z.number();
const month = z.string().regex(/^\d{4}-\d{2}$/);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}/);

/** Metadata every snapshot carries. */
const Meta = z.object({
  dataset: z.string(),
  source_id: z.string().optional(),
  source_title: z.string().optional(),
  source_url: z.string().optional(),
  imported_at: z.string().optional(),
  data_through: z.string().optional(),
  rows: z.number().int().nonnegative().optional(),
  attribution: z.string().optional(),
}).loose();

const Change = z.object({ from: month, from_value: num, pct: num }).loose();
const Trailing = z.object({
  latest_month: month, latest_value: num,
  change_1y: Change.optional(), change_3y: Change.optional(), change_5y: Change.optional(), change_10y: Change.optional(),
}).loose();
const Series = z.object({
  available: z.boolean(),
  region: z.string().optional(),
  points: z.array(z.tuple([month, num])).optional(),
  trailing: Trailing.optional(),
}).loose();
const Market = z.object({ meta: Meta, series: z.record(z.string(), Series) });

const Parcel = z.object({ map_id: z.string(), acreage: num.nullable() });
const Transaction = z.object({
  id: z.string(),
  date: day.nullable(),
  year: z.number().int().nullable(),
  price: num.nullable(),
  total_acreage: num.nullable(),
  acreage_complete: z.boolean(),
  uncertain: z.boolean(),
  flags: z.array(z.string()),
  parcel_count: z.number().int().positive(),
  parcels: z.array(Parcel).min(1),
  land_use: z.string(),
  instrument: z.object({ year: z.number().int(), number: z.string() }).nullable(),
});

const Route = z.object({ min: num, mi: num });
const AreaTag = z.object({ ar: z.enum(['town', 'west', 'east', 'other']), b: z.string(), mi: num });
const AreaCell = z.object({ parcels: z.number().int(), acres: num, parcels_100ac: z.number().int(), acres_100ac: num, sales: z.number().int() });

const Cell = z.object({ e: num.nullable(), m: num.nullable().optional(), m_note: z.string().optional() });

const SoldMonths = z.array(z.object({ month, sold: z.number().int().nonnegative(), median: num.nullable() })).min(1);

const Population = z.object({
  meta: Meta.extend({ released: day, data_through: day }),
  points: z.array(z.object({
    year: z.number().int(),
    population: z.number().int().positive(),
    kind: z.enum(['count', 'estimate', 'projection']),
  })).length(2),
});

export const DATASETS = {
  sales: z.object({
    meta: Meta.extend({
      data_from: day, data_through: day, coverage_note: z.string(), label: z.string().optional(), landing_page: z.string().optional(),
      summary: z.object({ transactions_by_year: z.record(z.string(), z.number().int()) }).loose(),
    }),
    transactions: z.array(Transaction),
  }),
  market_county: Market,
  market_zip: Market,
  market_metro: Market,
  // Homes sold and median price per month: the home county, and each edge county by FIPS (Redfin).
  closed_sales: z.object({ meta: Meta, months: SoldMonths, neighbors: z.record(z.string(), z.object({ name: z.string(), months: SoldMonths })) }),
  census: z.object({ meta: Meta.extend({ geographies: z.record(z.string(), z.string()) }), geos: z.record(z.string(), z.record(z.string(), Cell)) }),
  decennial: z.object({ meta: Meta, counts: z.record(z.string().regex(/^\d{4}$/), z.record(z.string(), num)) }),
  permits: z.object({
    meta: Meta.extend({ data_from: z.string().optional() }),
    years: z.array(z.object({ year: z.number().int(), units_total: num, units_1: num, imputed: z.boolean(), value_total: num.optional() }).loose()),
    // Single-family houses per year for neighboring counties and Virginia, keyed by FIPS.
    compare: z.record(z.string(), z.object({
      name: z.string(),
      years: z.array(z.object({ year: z.number().int(), units_1: num, value_1: num, reported_1: num })),
    })).optional(),
    // Houses so far in the year after the last full one, beside the same months a year earlier, keyed by county FIPS.
    ytd: z.object({
      year: z.number().int(), through: z.string().regex(/^\d{4}-\d{2}$/),
      counties: z.record(z.string(), z.object({ units_1: num, reported_1: num, before_1: num, before_reported_1: num })),
    }).nullable(),
  }),
  population_estimates: Population,
  population_projections: Population,
  // Census Bureau estimates for every county in the region, by FIPS: one method, for comparing them.
  population_region: z.object({
    meta: Meta,
    counties: z.record(z.string(), z.object({ base: z.number().int().positive(), points: z.array(z.object({ year: z.number().int(), population: z.number().int().positive() })).min(2) })),
  }),
  build_prices: z.object({
    meta: Meta.extend({ base: z.string() }),
    years: z.array(z.object({ year: z.number().int(), fisher: num, laspeyres: num })).min(1),
  }),
  communities: z.object({
    meta: Meta,
    communities: z.array(z.object({ name: z.string(), lat: num, lon: num, gnis_id: num.optional(), class: z.string().optional() }).loose()),
  }),
  parcels: z.object({
    meta: Meta.extend({
      bbox: z.array(num).length(4).optional(),
      flood: z.object({ effective: z.string().optional(), parcels_touching_sfha: z.number().int() }).loose().optional(),
      sales_join: z.object({ matched: z.number().int(), parcels: z.number().int(), rate: num }).optional(),
      sales_unmatched: z.array(z.string()).optional(),
    }),
    parcels: z.record(z.string(), z.object({ a: num.optional(), c: z.tuple([num, num]).optional(), f: z.array(z.string()).optional(), fs: num.optional() }).loose()),
  }),
  flood: z.object({ meta: Meta }),
  // Percent of each parcel under `gentle_under` percent slope (pipeline/datasets/slope.py). Tiny parcels are left out.
  slope: z.object({ meta: Meta.extend({ gentle_under: num }), parcels: z.record(z.string(), num.min(0).max(100)) }),
  // Percent of each parcel per septic rating, in the order of `ratings`; the rest of 100 is not rated (pipeline/datasets/soils.py).
  soils: z.object({
    meta: Meta.extend({ ratings: z.tuple([z.literal('Very limited'), z.literal('Somewhat limited'), z.literal('Not limited')]) }),
    parcels: z.record(z.string(), z.tuple([num, num, num])),
  }),
  regional_drive: z.object({
    meta: Meta.extend({ vintage: z.number().int(), imported_at: day }),
    origins: z.tuple([z.string(), z.string()]),
    routes: z.array(z.object({ name: z.string(), park: z.boolean(), minutes: z.tuple([num.positive(), num.positive()]) })).min(1),
  }),
  // Estimated drive time to the town, built by hand by pipeline/drive_times.py.
  drive: z.object({
    meta: Meta.extend({
      center: z.object({ name: z.string(), lat: num, lon: num }),
      source: z.object({ name: z.string(), url: z.string() }),
      bands: z.array(z.string()).min(2),
      method: z.string(),
    }),
    communities: z.record(z.string(), Route),
    parcels: z.record(z.string(), Route),
    summary: z.record(z.enum(['town', 'west', 'east', 'other']), z.record(z.string(), z.object({ parcels: z.number().int(), acres: num }))),
  }),
  // Focus area: which area (town, west, east, other) and distance band each parcel, sale and community is in.
  areas: z.object({
    meta: Meta.extend({
      zip: z.string(),
      center: z.object({ name: z.string(), lat: num, lon: num }),
      areas: z.array(z.object({ id: z.enum(['town', 'west', 'east', 'other']), name: z.string(), note: z.string().optional() })).length(4),
      bands: z.array(z.string()).min(2),
      big_acres: num,
      note: z.string().optional(),
    }),
    parcels: z.record(z.string(), AreaTag),
    sales: z.record(z.string(), AreaTag.extend({ p: z.string() })),
    communities: z.record(z.string(), AreaTag),
    unplaced_sales: z.array(z.string()),
    summary: z.record(z.enum(['town', 'west', 'east', 'other']), z.object({ all: AreaCell, bands: z.record(z.string(), AreaCell) })),
  }),
  broadband: z.object({
    meta: Meta.extend({ focus: z.string(), state: z.string(), names: z.record(z.string(), z.string()), note: z.string() }),
    periods: z.array(z.object({
      vintage: z.number().int(), period: z.string(),
      geos: z.record(z.string(), z.object({ households: Cell, broadband: Cell, share: num.nullable() })),
    })).min(1),
  }),
  agenda_watch: z.object({ meta: Meta, seen: z.record(z.string(), z.object({ date: day, body: z.string().optional() }).loose()) }),
  provenance: z.object({
    versions: z.array(z.object({ dataset: z.string(), sources: z.array(z.string()), imported_at: z.string().optional(), data_through: z.string().optional(), rows: z.number().int().optional() }).loose()),
  }),
  places: z.object({
    meta: Meta.extend({ collections: z.record(z.string(), z.object({ title: z.string(), source_url: z.string(), checked: z.string() }).loose()) }),
    places: z.array(z.object({ id: z.string() }).loose()),
  }),
} as const;

export type DatasetName = keyof typeof DATASETS;
export type Dataset<N extends DatasetName> = z.infer<(typeof DATASETS)[N]>;
export type Transaction = z.infer<typeof Transaction>;
