// The ZIP page: one page per ZIP listed in pipeline/sources.yaml, with its home value series and Census estimates.
import { load, pipelineConfig } from '../data';
import { share } from '../figures/census';

export const zipPaths = () => pipelineConfig().county.zips.map((zip) => ({ params: { zip } }));

export function zipData(zip: string) {
  const market = load('market_zip');
  const census = load('census');
  const zcta = census?.geos[`zcta-${zip}`];
  const county = census?.geos.county;
  return {
    market, census, zcta, county,
    series: market?.series[zip] ?? null,
    popShare: zcta && county ? share(zcta.B01003_001, county.B01003_001) : null,
  };
}
