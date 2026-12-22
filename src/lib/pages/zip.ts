// The ZIP page: one page per ZIP listed in pipeline/sources.yaml, with its home value series and Census estimates.
import { countyTrendOverlays } from '../figures/home-value-trend';
import { homeCounty, load, regionCounties } from '../data';
import { share } from '../figures/census';
import { driveFigures, zipSalesByArea } from '../figures/areas';
import { fmtDate, fmtN, homeValue, monthYear, usd } from '../figures/format';
import { regionalDrive } from './regional-drive';
import { communitySlug } from '../figures/communities';

// Only the home county's ZIPs get a page; edge-county ZIPs (e.g. 22740, Sperryville, and 22973, Stanardsville) are map and land data only.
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
  // Next door over the county line (#236): on the focus ZIP's page, each edge ZIP (22740, near Sperryville; 22973, near Stanardsville) gets a line
  // on the home value chart, a Census column and a short comparison. They have no page of their own.
  const focusZip = areas?.meta.zip === zip;
  const nearby = focusZip ? regionCounties().filter((c) => c.role === 'edge').flatMap((c) => c.zips.map((z) => ({
    zip: z, name: `ZIP ${z} (near ${c.place ?? c.short})`, place: c.place ?? c.short, side: c.side ?? null,
    series: market?.series[z]?.available ? market.series[z] : null, zcta: census?.geos[`zcta-${z}`] ?? null,
  }))).filter((n) => n.series || n.zcta).map((n) => ({ ...n, facts: nearbyFacts(n, zip, market?.series[zip]) })) : [];
  const zipOverlays = nearby.flatMap((n) => n.series?.points?.length ? [{ name: n.name, points: n.series.points }] : []);
  return {
    market, overlays: [...zipOverlays, ...countyTrendOverlays(load('market_county'))], census, zcta, county, minutes, byArea, nearby,
    compareNote: zipOverlays.length ? `Comparison lines represent whole counties, plus ${zipOverlays.map((o) => o.name).join(' and ')} just over the county line. The highlighted line represents this ZIP.` : undefined,
    regional: focusZip ? regionalDrive() : null,
    series: market?.series[zip] ?? null,
    popShare: zcta && county ? share(zcta.B01003_001, county.B01003_001) : null,
  };
}

type Trailing = { latest_value: number; latest_month: string; change_5y?: { pct: number } };
/** The two lines under "Next door": home value against this ZIP's, then the Census basics. */
function nearbyFacts(n: { series: { trailing?: Trailing } | null; zcta: Record<string, { e?: number | null; m?: number | null } | undefined> | null },
  zip: string, here?: { available?: boolean; trailing?: Trailing }) {
  const t = n.series?.trailing, h = here?.available ? here.trailing : undefined, c = n.zcta;
  return [
    t && `Typical home value ${homeValue(t.latest_value)}${h ? `, against ${homeValue(h.latest_value)} in ZIP ${zip}` : ''} (Zillow, ${monthYear(t.latest_month)})${t.change_5y ? `; ${t.change_5y.pct >= 0 ? 'up' : 'down'} ${Math.abs(t.change_5y.pct)}% over 5 years` : ''}.`,
    c && `About ${fmtN(c.B01003_001?.e)} residents (± ${fmtN(c.B01003_001?.m)}), median owner-occupied home value ${usd(c.B25077_001?.e)}, median household income ${usd(c.B19013_001?.e)} (Census ACS estimates; full figures in the table below).`,
  ].filter((f): f is string => !!f);
}
