// Words for the homepage title, opening and "Why build west of Madison" pitch, from src/content/pitch.yaml. Figures come from figures/invest.ts.
import { z } from 'astro/zod';
import { https } from '../data/fields';
import { checkYaml, readYaml } from '../data/files';

const Pitch = z.object({
  title: z.string().min(20).max(90),
  description: z.string().min(70).max(160),
  h1: z.string().min(20).max(100),
  lede: z.string().min(40).max(500),
  communities: z.string().min(1).max(40),
  heading: z.string().min(1).max(60),
  intro: z.string().min(40).max(400),
  cta: z.object({ label: z.string().min(1).max(40), url: https }).strict(),
  note: z.string().min(20).max(240),
}).strict();
type PitchCopy = z.infer<typeof Pitch>;

export const parsePitch = (text: string): PitchCopy => checkYaml('src/content/pitch.yaml', Pitch, text);
export const PITCH: PitchCopy = readYaml('src/content/pitch.yaml', Pitch);
