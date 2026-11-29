// Words for the homepage "Why Madison County" section, from src/content/pitch.yaml. Figures come from figures/invest.ts.
import { z } from 'astro/zod';
import { checkYaml, readYaml } from '../data/files';

const Pitch = z.object({
  heading: z.string().min(1).max(60),
  intro: z.string().min(40).max(320),
  cta: z.object({ label: z.string().min(1).max(40), url: z.string().regex(/^https:\/\/\S+$/) }).strict(),
  note: z.string().min(20).max(240),
}).strict();
type PitchCopy = z.infer<typeof Pitch>;

export const parsePitch = (text: string): PitchCopy => checkYaml('src/content/pitch.yaml', Pitch, text);
export const PITCH: PitchCopy = readYaml('src/content/pitch.yaml', Pitch);
