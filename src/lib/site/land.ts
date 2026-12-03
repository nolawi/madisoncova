// Words for the homepage "Land west of town" section (issue #138), from src/content/land.yaml. The figures come from
// src/lib/pages/land.ts; this file only reads and checks the copy.
import { z } from 'astro/zod';
import { checkYaml, readYaml } from '../data/files';

const Key = z.string().regex(/^[a-zA-Z][a-zA-Z0-9]*$/);
const Land = z.object({
  heading: z.string().min(1).max(60),
  intro: z.string().min(40).max(320),
  figures: z.object({ acres: z.string().min(5).max(80), large: z.string().min(5).max(80), perAcre: z.string().min(5).max(80) }).strict(),
  table: z.string().min(5).max(80),
  caveat: z.string().min(40).max(400),
  sources: z.array(Key).min(1).max(5),
  checked: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
}).strict();
type LandCopy = z.infer<typeof Land>;

export const parseLand = (text: string): LandCopy => checkYaml('src/content/land.yaml', Land, text);
export const LAND: LandCopy = readYaml('src/content/land.yaml', Land);
