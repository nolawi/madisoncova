// Captions for every chart and table, and chart titles, from src/content/captions.yaml (keyed by id).
import { z } from 'astro/zod';
import { checkYaml, readYaml } from '../data/files';
import { fill, type Values } from './page-words';

const Words = z.object({ title: z.string().min(3).max(80).optional(), caption: z.string().min(10).max(320) }).strict();
const Captions = z.record(z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/), Words);
type CaptionWords = z.infer<typeof Captions>;

export const parseCaptions = (text: string): CaptionWords => checkYaml('src/content/captions.yaml', Captions, text);
const CAPTIONS: CaptionWords = readYaml('src/content/captions.yaml', Captions);

/** One caption with its figures filled in. An unknown id, or a figure with no value, fails the build. */
export function captionFor(id: string, values: Values = {}): string {
  const words = CAPTIONS[id];
  if (!words) throw new Error(`src/content/captions.yaml: no caption "${id}"`);
  const text = fill(words.caption, values);
  if (text === null) throw new Error(`src/content/captions.yaml: "${id}" has a figure with no value`);
  return text;
}

/** A chart's title, when it has one, and its caption. */
export const chartWords = (id: string, values: Values = {}) => ({ caption: captionFor(id, values), title: CAPTIONS[id].title });
