// Projects next door for the growth page, from src/content/growth-nearby.yaml. Figures come from figures/region.ts.
import { z } from 'astro/zod';
import { day, https } from '../data/fields';
import { checkYaml, readYaml } from '../data/files';
import { STATUS_LABEL } from '../figures/growth';

const Cite = z.object({ name: z.string().min(1), url: https }).strict();
const GrowthNearby = z.object({
  checked: day,
  note: z.string().min(20).max(320),
  rules: z.record(z.string().regex(/^\d{5}$/), z.object({ text: z.string().min(20).max(240), source: Cite }).strict()),
  projects: z.array(z.object({
    name: z.string().min(1).max(80), where: z.string().min(1).max(60),
    status: z.string().refine((s) => s in STATUS_LABEL, { message: 'unknown status' }),
    date: day, text: z.string().min(30).max(320), source: Cite,
  }).strict()).min(1),
}).strict();

const FILE = 'src/content/growth-nearby.yaml';
export const parseGrowthNearby = (text: string) => checkYaml(FILE, GrowthNearby, text);
export const GROWTH_NEARBY = readYaml(FILE, GrowthNearby);
