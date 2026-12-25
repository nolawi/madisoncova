// Words for the homepage "What the county allows" section (issue #80), from src/content/allows.yaml: zoning rules
// for building a home in the main rural districts and the steps to a building permit, each with its source key.
import { z } from 'astro/zod';
import { day, sourceKey } from '../data/fields';
import { checkYaml, readYaml } from '../data/files';

const District = z.object({
  code: z.string().regex(/^[A-Z]-\d$/),
  name: z.string().min(1).max(40),
  where: z.string().min(10).max(120),
  min_lot: z.string().min(1).max(60),
  per_home: z.string().min(1).max(80),
  width: z.string().min(1).max(20),
  yards: z.string().min(1).max(80),
  subdivide: z.string().min(1).max(80),
  section: z.string().min(1).max(60),
}).strict();
const Fee = z.object({ text: z.string().min(5).max(140), amount: z.number().int().positive().max(10_000) }).strict();
const Step = z.object({ step: z.string().min(1).max(40), detail: z.string().min(20).max(260), source: sourceKey, also: z.array(sourceKey).max(3).optional(), fee: Fee.optional() }).strict();
const Fees = z.object({
  summary: z.string().min(40).max(320).refine((t) => t.includes('{total}'), 'needs {total}'),
  sources: z.array(sourceKey).min(1).max(5),
  checked: day,
}).strict();
const Cta = z.object({ label: z.string().min(1).max(30), source: sourceKey }).strict();
const Allows = z.object({
  heading: z.string().min(1).max(60),
  intro: z.string().min(40).max(320),
  districts: z.array(District).min(1).max(6),
  steps: z.array(Step).min(1).max(8),
  fees: Fees,
  note: z.string().min(20).max(320),
  ordinance: sourceKey,
  cta: Cta,
  checked: day,
}).strict();
type AllowsCopy = z.infer<typeof Allows>;

export const parseAllows = (text: string): AllowsCopy => checkYaml('src/content/allows.yaml', Allows, text);
export const ALLOWS: AllowsCopy = readYaml('src/content/allows.yaml', Allows);
