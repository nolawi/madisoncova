// The buyer's checklist on /parcels/ (src/content/checklist.yaml): each item names its official source by key.
import { z } from 'astro/zod';
import { readYaml } from '../data/files';
import { source } from './sources';

const Checklist = z.object({
  heading: z.string().min(10),
  intro: z.string().min(20),
  items: z.array(z.object({ check: z.string().min(3), detail: z.string().min(20), source: z.string() }).strict()).min(3),
}).strict();

const FILE = readYaml('src/content/checklist.yaml', Checklist);

/** The checklist with each item's source resolved (an unknown key throws at build time). */
export const CHECKLIST = { ...FILE, items: FILE.items.map((i) => ({ ...i, source: source(i.source) })) };
