// Words, search links and hand-entered listings for "Land for sale now: 3 to 20 acres" in the homepage land section,
// from src/content/land-for-sale.yaml. Placing each lot and the price per acre happen in src/lib/pages/land-for-sale.ts.
import { z } from 'astro/zod';
import { regionCounties } from '../data';
import { checkYaml, readYaml } from '../data/files';

const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Https = z.string().regex(/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}\/\S*$/);
const Fact = z.string().min(3).max(110);
/** Facts restated from the listing description, in our own words. Each is optional: leave out what the listing does not say. */
const Facts = z.object({
  septic: Fact.optional(), water: Fact.optional(), power: Fact.optional(), access: Fact.optional(),
  zoning: Fact.optional(), land: Fact.optional(), taxes: z.number().int().nonnegative().optional(), taxYear: z.number().int().min(2000).max(2100).optional(),
}).strict();
const Step = z.object({
  date: Day,
  event: z.enum(['listed', 'cut', 'raised', 'removed', 'relisted']),
  price: z.number().int().positive(),
}).strict();
const Listing = z.object({
  address: z.string().min(3).max(60),
  price: z.number().int().positive(),
  acres: z.number().positive(),
  listed: Day.optional(),
  parcel: z.string().regex(/^[0-9]+[A-Z]?(-[0-9A-Z]+)+$/).optional(),
  county: z.string().regex(/^\d{5}$/).optional(),
  at: z.tuple([z.number().min(-84).max(-75), z.number().min(36).max(40)]).optional(),
  /** A lot in an edge county that is in VGIN (Greene): what python3 -m pipeline.lot_check prints for its tax map IDs. */
  record: z.object({
    parcels: z.array(z.string().regex(/^[0-9A-Z]+(-[0-9A-Z]+)+$/)).min(1).max(6), acres: z.number().positive(),
    flood: z.object({ zones: z.array(z.string()).min(1), share: z.number().positive().max(1) }).strict().optional(),
  }).strict().optional(),
  url: Https,
  note: z.string().min(5).max(120).optional(),
  nearby: z.literal(true).optional(),
  facts: Facts.optional(),
  caution: z.string().min(10).max(160).optional(),
  pick: z.enum(['top', 'star']).optional(),
  why: z.string().min(5).max(80).optional(),
  history: z.array(Step).min(1).max(20).optional(),
}).strict();
const LandForSale = z.object({
  heading: z.string().min(1).max(60),
  intro: z.string().min(40).max(240),
  empty: z.string().min(40).max(240),
  note: z.string().min(20).max(240),
  min: z.number().positive(),
  max: z.number().positive(),
  checked: Day,
  searches: z.array(z.object({ label: z.string().min(5).max(60), url: Https }).strict()).min(1).max(6),
  listings: z.array(Listing).max(30),
}).strict().superRefine((d, ctx) => {
  const region = regionCounties();
  if (d.min >= d.max) ctx.addIssue({ code: 'custom', path: ['max'], message: 'max must be above min' });
  d.listings.forEach((l, i) => {
    const h = l.history ?? [];
    if (h.some((x, j) => j > 0 && x.date < h[j - 1].date)) ctx.addIssue({ code: 'custom', path: ['listings', i, 'history'], message: `${l.address}: history is not in date order` });
    if (h.length && h.at(-1)!.price !== l.price) ctx.addIssue({ code: 'custom', path: ['listings', i, 'history'], message: `${l.address}: the last history price is not the list price` });
    // A lot in an edge county (sources.yaml `region`) has no parcel data: it is placed at the listing's own map pin (#235).
    const county = l.county ? region.find((c) => c.fips === l.county) : region[0];
    if (!county) ctx.addIssue({ code: 'custom', path: ['listings', i, 'county'], message: `${l.address}: county ${l.county} is not in the region (pipeline/sources.yaml)` });
    else if (county.role === 'edge') {
      if (!l.at || l.parcel) ctx.addIssue({ code: 'custom', path: ['listings', i, 'at'], message: `${l.address}: a lot in ${county.name} needs \`at\` (the listing's map pin) and no parcel` });
      if (l.nearby) ctx.addIssue({ code: 'custom', path: ['listings', i, 'nearby'], message: `${l.address}: nearby is only for Madison lots` });
    } else if (!l.parcel || l.at) ctx.addIssue({ code: 'custom', path: ['listings', i, 'parcel'], message: `${l.address}: a Madison lot needs a parcel (and no \`at\`)` });
    if (l.record && county?.role !== 'edge') ctx.addIssue({ code: 'custom', path: ['listings', i, 'record'], message: `${l.address}: record is only for a lot over the county line` });
    if (l.why && !l.pick) ctx.addIssue({ code: 'custom', path: ['listings', i, 'why'], message: `${l.address}: why needs a pick` });
    if (l.acres < d.min || l.acres > d.max) {
      ctx.addIssue({ code: 'custom', path: ['listings', i, 'acres'], message: `${l.address}: ${l.acres} acres is outside ${d.min} to ${d.max}` });
    }
  });
});
type LandForSaleCopy = z.infer<typeof LandForSale>;

export const parseLandForSale = (text: string): LandForSaleCopy => checkYaml('src/content/land-for-sale.yaml', LandForSale, text);
export const LAND_FOR_SALE: LandForSaleCopy = readYaml('src/content/land-for-sale.yaml', LandForSale);
