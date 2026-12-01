// Titles and captions for the shared secondary charts, from src/content/charts.yaml (keyed by chart id).
import { z } from 'astro/zod';
import { checkYaml, readYaml } from '../data/files';

const Words = z.object({ title: z.string().min(3).max(80).optional(), caption: z.string().min(10).max(320) }).strict();
const Charts = z.record(z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/), Words);
type ChartWords = z.infer<typeof Charts>;

export const parseCharts = (text: string): ChartWords => checkYaml('src/content/charts.yaml', Charts, text);
const CHARTS: ChartWords = readYaml('src/content/charts.yaml', Charts);

/** The words for one chart; throws on an unknown id so a typo fails the build. */
export function chartWords(id: string) {
  const w = CHARTS[id];
  if (!w) throw new Error(`src/content/charts.yaml: no chart "${id}"`);
  return w;
}
