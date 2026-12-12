import type { Dataset } from '../data/schemas';
import type { Series } from './charts';

export function populationSeries(
  estimates: Dataset<'population_estimates'>,
  projections: Dataset<'population_projections'>,
  labels: { historical: string; projected: string },
): Series[] {
  return [
    { name: labels.historical, points: estimates.points.map(({ year, population }) => ({ x: year, v: population })) },
    { name: labels.projected, points: projections.points.map(({ year, population }) => ({ x: year, v: population })) },
  ];
}
