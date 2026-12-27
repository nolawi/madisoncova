// Words for the homepage's land sales, population and services blocks, from src/content/home.yaml.
import { z } from 'astro/zod';
import { readYaml } from '../data/files';

const text = z.string().min(1);
export const HOME_WORDS = readYaml('src/content/home.yaml', z.object({
  landSales: z.object({
    heading: text, county: text, zip: text, focus: text, latest: text, count: text, median: text, thin: text, empty: text,
    browse: text, source: text, coverage: text, limitations: text, unknown: text,
  }).strict(),
  population: z.object({ heading: text, historical: text, projected: text, label: text, estimateRelease: text, projectionRelease: text }).strict(),
  services: z.object({
    broadband: z.object({ heading: text, detail: text, mapLabel: text, sourcePrefix: text }).strict(),
    schools: z.object({ heading: text, detail: text, sourceLabel: text }).strict(),
    asOf: text, revised: text, checked: z.iso.date(),
  }).strict(),
}).strict());
