// Words and example estates for the homepage "What gets built here" section, from src/content/build.yaml.
// Permit figures come from figures/permits.ts.
import { z } from 'astro/zod';
import { day, placeId, taxMapId } from '../data/fields';
import { checkYaml, readYaml } from '../data/files';

const Example = z.object({
  address: z.string().min(1).max(60),
  status: z.enum(['for-sale', 'sold']),
  price: z.number().int().positive(),
  date: day,
  acres: z.number().positive(),
  sqft: z.number().int().positive().optional(),
  built: z.number().int().min(1700).max(2100).optional(),
  note: z.string().min(10).max(200),
  place: placeId.optional(),
  parcel: taxMapId.optional(),
  zillow: z.string().regex(/^https:\/\/www\.zillow\.com\/homedetails\/\S+$/),
}).strict();
const Build = z.object({
  heading: z.string().min(1).max(60),
  intro: z.string().min(40).max(320),
  note: z.string().min(20).max(320),
  checked: day,
  lcs: z.string().min(20).max(160),
  examples: z.array(Example).max(6),
}).strict();
type BuildCopy = z.infer<typeof Build>;

export const parseBuild = (text: string): BuildCopy => checkYaml('src/content/build.yaml', Build, text);
export const BUILD: BuildCopy = readYaml('src/content/build.yaml', Build);
