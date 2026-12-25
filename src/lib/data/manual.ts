// Hand-kept data in data/manual (besides places, which the pipeline publishes): tax rates, distance points and
// the links for the highest-sales cards.
import { z } from 'astro/zod';
import { day, https } from './fields';
import { checkYaml, readYaml } from './files';

const Src = z.object({ name: z.string().min(1), url: https }).strict();
const Pt = z.object({ name: z.string().min(1), lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) }).strict();
const Compare = z.object({
  tax: z.object({ year: z.number().int().min(2000), source: Src, rates: z.record(z.string().regex(/^\d{2}-\d{3}$/), z.number().positive().max(5)) }).strict(),
  home_tax: z.object({
    source: Src, checked: day,
    rates: z.record(z.string().regex(/^20\d{2}$/), z.number().positive().max(5)).refine((r) => Object.keys(r).length > 1, 'needs two years or more'),
    note: z.string().min(10).max(120).optional(),
    example: z.number().int().positive(),
  }).strict(),
  distances: z.object({ source: Src, from: Pt, to: z.array(Pt).min(1) }).strict(),
}).strict();
export type CompareData = z.infer<typeof Compare>;

export const parseCompare = (text: string): CompareData => checkYaml('data/manual/compare.yaml', Compare, text);
export const COMPARE: CompareData = readYaml('data/manual/compare.yaml', Compare);

const ZillowUrl = z.string().regex(/^https:\/\/www\.zillow\.com\/\S+$/);
const TopSales = z.object({
  count: z.number().int().min(1).max(12),
  highlight: z.number().int().positive(),
  zillow: z.record(z.string().regex(/^\d{4}-\d+$/), ZillowUrl),
  extra: z.array(z.object({
    date: day,
    price: z.number().int().positive(),
    acres: z.number().positive().optional(),
    parcels: z.array(z.string().min(1)).min(1),
    source: Src,
    zillow: ZillowUrl.optional(),
  }).strict()).default([]),
}).strict();
type TopSalesData = z.infer<typeof TopSales>;

export const parseTopSales = (text: string): TopSalesData => checkYaml('data/manual/top-sales.yaml', TopSales, text);
export const TOP_SALES: TopSalesData = readYaml('data/manual/top-sales.yaml', TopSales);
