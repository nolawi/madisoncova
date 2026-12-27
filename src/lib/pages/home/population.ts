// "Population" on the homepage: the county's estimates and projections as one chart (copy: src/content/home.yaml).
import { load } from '../../data';
import { fmtDate } from '../../figures/format';
import { populationSeries } from '../../figures/population';
import { captionFor } from '../../site/captions';
import { HOME_WORDS } from '../../site/home-words';
import { source } from '../../site/sources';

const copy = HOME_WORDS.population;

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
