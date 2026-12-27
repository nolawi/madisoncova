// "Population" on the homepage: the county's estimates and projections as one chart (copy: src/content/home-population.yaml).
import { z } from 'astro/zod';
import { load } from '../../data';
import { readYaml } from '../../data/files';
import { fmtDate } from '../../figures/format';
import { populationSeries } from '../../figures/population';
import { captionFor } from '../../site/captions';
import { source } from '../../site/sources';

const copy = readYaml('src/content/home-population.yaml', z.object({
  heading: z.string(), historical: z.string(), projected: z.string(), label: z.string(),
  estimateRelease: z.string(), projectionRelease: z.string(),
}));

/** Null until both datasets are published. */
export function populationBlock() {
  const estimates = load('population_estimates');
  const projections = load('population_projections');
  const series = estimates && projections ? populationSeries(estimates, projections, copy) : null;
  if (!estimates || !projections || !series) return null;
  return {
    heading: copy.heading, label: copy.label, caption: captionFor('home-population'), series,
    estimates: { source: source('cooperEstimates'), released: `${copy.estimateRelease} ${fmtDate(estimates.meta.released)}` },
    projections: { source: source('cooperProjections'), released: `${copy.projectionRelease} ${fmtDate(projections.meta.released.slice(0, 7))}` },
  };
}
