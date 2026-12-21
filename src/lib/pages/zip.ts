// The ZIP page: one page per ZIP listed in pipeline/sources.yaml, with its home value series and Census estimates.
import { countyTrendOverlays } from '../figures/home-value-trend';
import { homeCounty, load } from '../data';
import { share } from '../figures/census';
import { driveFigures, zipSalesByArea } from '../figures/areas';
import { fmtDate } from '../figures/format';
import { regionalDrive } from './regional-drive';
import { communitySlug } from '../figures/communities';

// Only the home county's ZIPs get a page; edge-county ZIPs (e.g. 22740, Sperryville) are map and land data only.
export const zipPaths = () => homeCounty().zips.map((zip) => ({ params: { zip } }));

export function zipData(zip: string) {
  const market = load('market_zip');
  const census = load('census');
  const zcta = census?.geos[`zcta-${zip}`];
  const county = census?.geos.county;
  // "Minutes from town" (issue #78): only for the focus ZIP in data/manual/areas.yaml.
  const areas = load('areas');
  const drive = load('drive');
  const minutes = areas && drive && areas.meta.zip === zip ? {
    ...(() => { const f = driveFigures(drive, areas); return { ...f, communities: f.communities.map((c) => ({ ...c, slug: communitySlug(c.name) })) }; })(),
    bands: drive.meta.bands.map((b) => ({ band: b, ...(drive.summary.west?.[b] ?? { parcels: 0, acres: 0 }) })),
    method: drive.meta.method, source: drive.meta.source, built: drive.meta.imported_at ? fmtDate(drive.meta.imported_at.slice(0, 10)) : null,
  } : null;
  const sales = load('sales');
  const byArea = areas && sales && areas.meta.zip === zip ? {
    ...zipSalesByArea(areas, sales.transactions),
    span: `${fmtDate(sales.meta.data_from)} to ${fmtDate(sales.meta.data_through)}`,
  } : null;
  return {
    market, overlays: countyTrendOverlays(load('market_county')), census, zcta, county, minutes, byArea,
    regional: areas?.meta.zip === zip ? regionalDrive() : null,
    series: market?.series[zip] ?? null,
    popShare: zcta && county ? share(zcta.B01003_001, county.B01003_001) : null,
  };
}
