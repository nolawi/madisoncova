// Words for the homepage "Downtown Madison is changing" section (issue #79), from src/content/downtown.yaml.
import { z } from 'astro/zod';
import { checkYaml, readYaml } from '../data/files';

const Parcel = z.object({
  parcel: z.string().regex(/^[0-9]+[A-Z]?(-[0-9A-Z]+)+$/),
  address: z.string().min(1).max(60),
  what: z.string().min(10).max(200),
  result: z.string().min(1).max(60).optional(),
  source: z.string().regex(/^[a-zA-Z][a-zA-Z0-9]*$/),
}).strict();
const Downtown = z.object({
  heading: z.string().min(1).max(60),
  intro: z.string().min(40).max(360),
  parcels: z.array(Parcel).min(1).max(6),
  market: z.object({
    name: z.string().min(1).max(40),
    tagline: z.string().min(1).max(80),
    source: z.string().regex(/^[a-zA-Z][a-zA-Z0-9]*$/),
    summary: z.string().min(40).max(300),
    uses: z.array(z.string().min(5).max(100)).min(1).max(8),
    status: z.string().min(20).max(300),
  }).strict(),
  land: z.object({
    heading: z.string().min(1).max(60),
    intro: z.string().min(40).max(300),
    note: z.string().min(20).max(300),
  }).strict(),
  note: z.string().min(20).max(240),
  checked: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
}).strict();
type DowntownCopy = z.infer<typeof Downtown>;

export const parseDowntown = (text: string): DowntownCopy => checkYaml('src/content/downtown.yaml', Downtown, text);
export const DOWNTOWN: DowntownCopy = readYaml('src/content/downtown.yaml', Downtown);
