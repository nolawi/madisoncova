// Site identity, page labels for breadcrumbs, and JSON-LD builders. Section facts come from src/content/sections.yaml.
import { REGISTRY, SECTIONS } from './sections';

export const SITE_NAME = 'Madison County, VA guide';
export const PUBLISHER = 'Log Cabin Scout';
export const PUBLISHER_URL = 'https://logcabinscout.com/';
export const PUBLISHER_SAME_AS = ['https://www.instagram.com/logcabinscout/'];
export const TITLE_SUFFIX = ' | Log Cabin Scout';
export const DEFAULT_IMAGE = 'og/default.png';
export const DEFAULT_IMAGE_ALT = 'Log Cabin Scout cabin mark with the words Madison County, Virginia: a Log Cabin Scout guide';

/** Social preview per section (rendered by `npm run og` from sections.yaml), with its alt text. */
export const SECTION_IMAGES: Record<string, [string, string]> = Object.fromEntries(
  SECTIONS.filter((x) => x.image).map((x) => [x.key, [`og/${x.key}.png`, x.image!.alt]]),
);

/** Social image and alt text for a path relative to the base. */
export function imageFor(rel: string): [string, string] {
  const sec = SECTIONS.find((x) => rel.startsWith(x.path) || rel.split('/')[0] === x.path.split('/')[0]);
  return (sec && SECTION_IMAGES[sec.key]) || [DEFAULT_IMAGE, DEFAULT_IMAGE_ALT];
}

/** Sections on the homepage hub and in every footer, in hub order: [path, name]. */
export const HUB_SECTIONS: [string, string][] = SECTIONS.filter((x) => x.hub).map((x) => [x.path, x.name]);

/** Top menu: [path, label]. */
export const MENU: [string, string][] = REGISTRY.menu.map((p) => {
  const x = SECTIONS.find((y) => y.path === p)!;
  return [p, x.nav ?? x.name];
});

/** Breadcrumb labels for each page path (relative to the base). A segment without a label is skipped. */
export const PAGE_LABELS: Record<string, string> = {
  ...Object.fromEntries(SECTIONS.map((x) => [x.path, x.crumb ?? x.nav ?? x.name])),
  ...REGISTRY.pages,
};

export interface Crumb { name: string; path: string }

/** Breadcrumb trail for a path relative to the base ('' = home). Home is always first. */
export function crumbsFor(rel: string): Crumb[] {
  const out: Crumb[] = [{ name: 'Home', path: '' }];
  const parts = rel.split('/').filter(Boolean);
  for (let i = 1; i <= parts.length; i++) {
    const p = parts.slice(0, i).join('/') + '/';
    if (PAGE_LABELS[p]) out.push({ name: PAGE_LABELS[p], path: p });
  }
  return out;
}

/** Title with the site suffix, unless the page title already names Log Cabin Scout. */
export function fullTitle(title: string): string {
  return title.includes(PUBLISHER) ? title : title + TITLE_SUFFIX;
}

export const COUNTY_PLACE = {
  '@type': 'AdministrativeArea',
  name: 'Madison County, Virginia',
  identifier: { '@type': 'PropertyValue', propertyID: 'FIPS', value: '51113' },
  containedInPlace: { '@type': 'State', name: 'Virginia', containedInPlace: { '@type': 'Country', name: 'United States' } },
  sameAs: ['https://www.madisonco.virginia.gov/', 'https://en.wikipedia.org/wiki/Madison_County,_Virginia'],
};

export interface DatasetSpec {
  name: string;
  description: string;
  /** Public source pages the dataset is derived from. */
  basedOn: { name: string; url: string }[];
  temporalCoverage?: string;
  spatial?: 'county' | 'zip';
}

/** The whole JSON-LD graph for one page. `origin` is the site URL including the base path, with a trailing slash. */
export function graphFor(opts: { origin: string; url: string; title: string; description: string; crumbs: Crumb[]; image: string; datasets?: DatasetSpec[]; extra?: object[]; citations?: { name: string; url: string }[] }) {
  const { origin, url, title, description, crumbs, image } = opts;
  const site = { '@id': origin + '#website' };
  const org = { '@id': PUBLISHER_URL + '#organization' };
  const graph: any[] = [
    { '@type': 'Organization', '@id': org['@id'], name: PUBLISHER, url: PUBLISHER_URL, logo: PUBLISHER_URL + 'logo-mark.svg', sameAs: PUBLISHER_SAME_AS },
    { '@type': 'WebSite', '@id': site['@id'], url: origin, name: SITE_NAME, alternateName: 'Madison County, Virginia guide from Log Cabin Scout', inLanguage: 'en-US', publisher: org, about: COUNTY_PLACE, isPartOf: { '@type': 'WebSite', url: PUBLISHER_URL, name: PUBLISHER } },
    { '@type': 'WebPage', '@id': url + '#webpage', url, name: title, description, inLanguage: 'en-US', isPartOf: site, publisher: org, primaryImageOfPage: { '@type': 'ImageObject', url: image },
      ...(crumbs.length > 1 ? { breadcrumb: { '@id': url + '#breadcrumb' } } : {}), about: COUNTY_PLACE,
      ...(opts.citations?.length ? { citation: opts.citations.map((c) => ({ '@type': 'CreativeWork', name: c.name, url: c.url })) } : {}) },
  ];
  if (crumbs.length > 1) {
    graph.push({ '@type': 'BreadcrumbList', '@id': url + '#breadcrumb', itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: origin + c.path })) });
  }
  for (const d of opts.datasets ?? []) {
    graph.push({
      '@type': 'Dataset', name: d.name, description: d.description, url, isAccessibleForFree: true, creator: org, publisher: org,
      isBasedOn: d.basedOn.map((b) => ({ '@type': 'CreativeWork', name: b.name, url: b.url })),
      ...(d.temporalCoverage ? { temporalCoverage: d.temporalCoverage } : {}),
      spatialCoverage: d.spatial === 'zip' ? { '@type': 'Place', name: 'ZIP 22727, Madison, Virginia', containedInPlace: COUNTY_PLACE } : COUNTY_PLACE,
    });
  }
  graph.push(...(opts.extra ?? []));
  return { '@context': 'https://schema.org', '@graph': graph };
}

/** Safe for an inline <script type="application/ld+json">. */
export const serializeJson = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');

export const SOURCES = {
  county_sales: { name: 'Madison County verified sale data', url: 'https://www.madisonco.virginia.gov/DocumentCenter/View/51835' },
  zillow: { name: 'Zillow Research: Home Value Index (ZHVI)', url: 'https://www.zillow.com/research/data/' },
  acs: { name: 'U.S. Census Bureau, American Community Survey 5-year estimates', url: 'https://www.census.gov/programs-surveys/acs' },
  decennial: { name: 'U.S. Census Bureau, decennial census redistricting data (P.L. 94-171)', url: 'https://www.census.gov/programs-surveys/decennial-census/about/rdo/summary-files.html' },
  bps: { name: 'U.S. Census Bureau, Building Permits Survey', url: 'https://www.census.gov/construction/bps/' },
  vgin: { name: 'Virginia Geographic Information Network (VGIN) parcels', url: 'https://vgin.vdem.virginia.gov/' },
  fema: { name: 'FEMA National Flood Hazard Layer', url: 'https://www.fema.gov/flood-maps/national-flood-hazard-layer' },
  tiger: { name: 'U.S. Census Bureau TIGER/Line Shapefiles', url: 'https://www.census.gov/geographies/mapping-files/time-series/geo/tiger-line-file.html' },
  gnis: { name: 'USGS Geographic Names Information System', url: 'https://www.usgs.gov/tools/geographic-names-information-system-gnis' },
};
