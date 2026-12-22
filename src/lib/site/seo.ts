// Site identity (the site's own name; Log Cabin Scout is the publisher and the cabin listings), page labels for breadcrumbs, and JSON-LD builders. Section facts come from src/content/sections.yaml.
import { regionCounties } from '../data';
import { REGISTRY, SECTIONS } from './sections';
import { source } from './sources';

export const SITE_NAME = 'Madison County, VA Real Estate';
export const TAGLINE = 'Land, homes, growth and history in Madison County, Virginia';
export const PUBLISHER = 'Log Cabin Scout';
export const PUBLISHER_URL = 'https://logcabinscout.com/';
const PUBLISHER_SAME_AS = ['https://www.instagram.com/logcabinscout/'];
const TITLE_SUFFIX = ' | ' + SITE_NAME;
export const DEFAULT_IMAGE = 'og/default.png';
const DEFAULT_IMAGE_ALT = `Map of ZCTA 22727 with the Town of Madison marked, beside the name ${SITE_NAME}`;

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
const PAGE_LABELS: Record<string, string> = {
  ...Object.fromEntries(SECTIONS.map((x) => [x.path, x.crumb ?? x.nav ?? x.name])),
  ...REGISTRY.pages,
};

interface Crumb { name: string; path: string }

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

/** Longest title scripts/check-seo.mjs accepts. */
const TITLE_MAX = 110;

/** Title with the site name as suffix, unless the title already names the site or the suffix would push it past TITLE_MAX. */
export function fullTitle(title: string): string {
  return title.includes(SITE_NAME) || (title + TITLE_SUFFIX).length > TITLE_MAX ? title : title + TITLE_SUFFIX;
}

const COUNTY_PLACE = {
  '@type': 'AdministrativeArea',
  name: 'Madison County, Virginia',
  identifier: { '@type': 'PropertyValue', propertyID: 'FIPS', value: '51113' },
  // The county's internal point in the Census 2024 Gazetteer (38.412059, -78.276961), rounded.
  geo: { '@type': 'GeoCoordinates', latitude: 38.41, longitude: -78.28 },
  containedInPlace: { '@type': 'State', name: 'Virginia', containedInPlace: { '@type': 'Country', name: 'United States' } },
  sameAs: [source('county').url, 'https://en.wikipedia.org/wiki/Madison_County,_Virginia'],
};

/**
 * Places just over the county line that the site also covers (#229, #237), named the way visitors know the area
 * (Sperryville, Stanardsville), from pipeline/sources.yaml `region`. The site stays about Madison County; these widen its coverage.
 */
export const NEARBY_PLACES = regionCounties().filter((c) => c.role === 'edge' && c.place).map((c) => ({
  name: c.place!, county: c.name,
  schema: { '@type': 'Place', name: `${c.place}, Virginia`, address: { '@type': 'PostalAddress', addressLocality: c.place, addressRegion: 'VA', postalCode: c.zips[0], addressCountry: 'US' },
    containedInPlace: { '@type': 'AdministrativeArea', name: c.name } },
}));

const ZIP_ADDRESS = { '@type': 'PostalAddress', addressLocality: 'Madison', addressRegion: 'VA', postalCode: '22727', addressCountry: 'US' };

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
    { '@type': 'WebSite', '@id': site['@id'], url: origin, name: SITE_NAME, alternateName: 'Madison County, Virginia real estate guide', description: TAGLINE, inLanguage: 'en-US', publisher: org, about: COUNTY_PLACE,
      ...(NEARBY_PLACES.length ? { spatialCoverage: NEARBY_PLACES.map((p) => p.schema) } : {}) },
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
      spatialCoverage: d.spatial === 'zip' ? { '@type': 'Place', name: 'ZIP 22727, Madison, Virginia', address: ZIP_ADDRESS, containedInPlace: COUNTY_PLACE } : COUNTY_PLACE,
    });
  }
  graph.push(...(opts.extra ?? []));
  return { '@context': 'https://schema.org', '@graph': graph };
}

/** Safe for an inline <script type="application/ld+json">. */
export const serializeJson = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');

/** True for the public build; preview builds are kept out of search engines. */
export const isIndexable = process.env.PUBLIC_INDEXABLE === '1';
