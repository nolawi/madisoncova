import type { Dataset } from '../data/schemas';

export function countyTrendOverlays(market: Dataset<'market_county'> | null, exclude?: string) {
  return Object.entries(market?.series ?? {}).flatMap(([key, series]) =>
    key !== exclude && series.available && series.region && series.points?.length
      ? [{ name: series.region, points: series.points }]
      : [],
  );
}
