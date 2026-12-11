import { z } from 'astro/zod';
import { readYaml } from '../data/files';

const text = z.string().min(1);
const Copy = z.object({
  broadband: z.object({ heading: text, detail: text, mapLabel: text, sourcePrefix: text }).strict(),
  schools: z.object({ heading: text, detail: text, sourceLabel: text }).strict(),
  asOf: text,
  revised: text,
  checked: z.iso.date(),
}).strict();

export const HOME_SERVICES = readYaml('src/content/home-services.yaml', Copy);
