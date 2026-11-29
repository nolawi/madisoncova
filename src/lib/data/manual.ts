// Hand-kept data in data/manual (besides places, which the pipeline publishes): tax rates and distance points.
import { z } from 'astro/zod';
import { checkYaml, readYaml } from './files';

const Src = z.object({ name: z.string().min(1), url: z.string().regex(/^https:\/\/\S+$/) }).strict();
const Pt = z.object({ name: z.string().min(1), lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) }).strict();
const Compare = z.object({
  tax: z.object({ year: z.number().int().min(2000), source: Src, rates: z.record(z.string().regex(/^\d{2}-\d{3}$/), z.number().positive().max(5)) }).strict(),
  distances: z.object({ source: Src, from: Pt, to: z.array(Pt).min(1) }).strict(),
}).strict();
export type CompareData = z.infer<typeof Compare>;

export const parseCompare = (text: string): CompareData => checkYaml('data/manual/compare.yaml', Compare, text);
export const COMPARE: CompareData = readYaml('data/manual/compare.yaml', Compare);
