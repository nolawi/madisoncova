// Official and primary sources linked from each section, so readers (and search engines) can go straight to the
// government or research source behind the figures. Every URL was checked to load on 2026-11-29.
// Keys are the first path segment of a page ('' = homepage).

export interface OfficialLink { name: string; url: string; note: string }

const L = {
  county: { name: 'Madison County government', url: 'https://www.madisonco.virginia.gov/', note: 'Official county website' },
  quickfacts: { name: 'Census QuickFacts: Madison County', url: 'https://www.census.gov/quickfacts/madisoncountyvirginia', note: 'Population, housing and income at a glance' },
  censusProfile: { name: 'data.census.gov: Madison County profile', url: 'https://data.census.gov/profile/Madison_County,_Virginia?g=050XX00US51113', note: 'Full Census tables for the county' },
  zipProfile: { name: 'data.census.gov: ZCTA 22727 profile', url: 'https://data.census.gov/profile/22727?g=860XX00US22727', note: 'Census tables for the 22727 area' },
  salesData: { name: 'County verified sale data', url: 'https://www.madisonco.virginia.gov/DocumentCenter/View/51835', note: 'The county list behind every sale on this site' },
  reassessment: { name: 'County general reassessment', url: 'https://www.madisonco.virginia.gov/575/General-Reassessment', note: 'Assessed values and the reassessment schedule' },
  zillow: { name: 'Zillow Research housing data', url: 'https://www.zillow.com/research/data/', note: 'Home Value Index used for the market figures' },
  bps: { name: 'Census Building Permits Survey', url: 'https://www.census.gov/construction/bps/', note: 'New homes authorized each year' },
  agenda: { name: 'County Agenda Center', url: 'https://www.madisonco.virginia.gov/AgendaCenter', note: 'Board, Planning Commission and BZA agendas and minutes' },
  planning: { name: 'County Planning and Zoning', url: 'https://www.madisonco.virginia.gov/151/Planning-Zoning', note: 'Applications, the comprehensive plan and staff contacts' },
  zoning: { name: 'County zoning map and ordinances', url: 'https://www.madisonco.virginia.gov/402/Zoning-Map-Ordinances', note: 'Zoning districts and the ordinance text' },
  dhr: { name: 'Virginia DHR historic registers', url: 'https://www.dhr.virginia.gov/historic-registers/', note: 'Virginia Landmarks Register listings and nominations' },
  nrhp: { name: 'National Register of Historic Places', url: 'https://www.nps.gov/subjects/nationalregister/database-research.htm', note: 'National Park Service register database' },
  countyHistoric: { name: 'County historic sites and landmarks', url: 'https://www.madisonco.virginia.gov/623/Historic-Sites-Landmarks', note: "The county's own landmarks page" },
  shen: { name: 'Shenandoah National Park', url: 'https://www.nps.gov/shen/index.htm', note: 'National Park Service' },
  tiger: { name: 'Census TIGER/Line shapefiles', url: 'https://www.census.gov/geographies/mapping-files/time-series/geo/tiger-line-file.html', note: 'County line, roads, streams and park boundary' },
  gnis: { name: 'USGS Geographic Names Information System', url: 'https://www.usgs.gov/tools/geographic-names-information-system-gnis', note: 'Official community and feature names' },
  gis: { name: 'County GIS parcel viewer', url: 'https://www.webgis.net/va/Madison/', note: "The county's own parcel map" },
  fema: { name: 'FEMA Flood Map Service Center', url: 'https://msc.fema.gov/portal/home', note: 'Official flood maps by address' },
  vgin: { name: 'Virginia Geographic Information Network', url: 'https://vgin.vdem.virginia.gov/', note: 'Statewide parcel outlines' },
} satisfies Record<string, OfficialLink>;

export const OFFICIAL: Record<string, OfficialLink[]> = {
  '': [L.county, L.quickfacts, L.censusProfile, L.agenda, L.dhr],
  sales: [L.salesData, L.reassessment, L.gis],
  market: [L.zillow, L.quickfacts, L.bps],
  growth: [L.agenda, L.planning, L.zoning],
  places: [L.dhr, L.nrhp, L.countyHistoric],
  map: [L.tiger, L.gnis, L.shen],
  history: [L.censusProfile, L.bps, L.dhr, L.countyHistoric],
  parcels: [L.gis, L.fema, L.vgin],
  zip: [L.zipProfile, L.quickfacts],
  about: [L.county, L.quickfacts, L.censusProfile],
};

/** Official links for a path relative to the base. */
export const officialFor = (rel: string): OfficialLink[] => OFFICIAL[rel.split('/')[0]] ?? [];
