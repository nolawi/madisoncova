import { z } from 'astro/zod';
import { load } from '../data';
import { readYaml } from '../data/files';
import { fmtDate } from '../figures/format';
import { captionFor } from '../site/captions';
import { source } from '../site/sources';

const text = z.string().min(1);
const words = readYaml('src/content/regional-drive.yaml', z.object({
  heading: text, destination: text, cities: text, park: text, estimate: text, minutes: text,
  from: text, blueRidge: text, source: text, computed: text, method: text, link: text,
}));

export function regionalDrive() {
  const data = load('regional_drive');
  if (!data) return null;
  const routes = data.routes.map((route) => ({
    ...route,
    estimates: route.minutes.map((minutes) => `${words.estimate} ${Math.round(minutes)} ${words.minutes}`),
  }));
  return { ...words, table: captionFor('drive-regional'), origins: data.origins, routes, roads: source('tiger'),
    entrances: source('shenDirections'), built: fmtDate(data.meta.imported_at.slice(0, 10)) };
}
