// Links from a parcel map ID to this site's parcel lookup and to official county systems.
export const parcelLinks = (mapId: string): string =>
  `${import.meta.env.BASE_URL}parcels/?q=${encodeURIComponent(mapId)}`;

export const OFFICIAL = {
  gis: { label: 'Madison County GIS (parcels, zoning layer, owner and address search)', href: 'https://www.webgis.net/va/Madison/' },
  zoning: { label: 'County Zoning Map & Ordinances page', href: 'https://www.madisonco.virginia.gov/402/Zoning-Map-Ordinances' },
  code: { label: 'Madison County Code (zoning ordinance) on Municode', href: 'https://library.municode.com/va/madison_county/codes/code_of_ordinances' },
  planning: { label: 'Zoning & Planning office', href: 'https://www.madisonco.virginia.gov/198/Zoning-Planning' },
  building: { label: 'Building Department (permits)', href: 'https://www.madisonco.virginia.gov/160/Building-Department' },
  revenue: { label: 'Commissioner of the Revenue (assessments)', href: 'https://www.madisonco.virginia.gov/244/Commissioner-of-Revenue' },
  reassessment: { label: '2025 General Reassessment', href: 'https://www.madisonco.virginia.gov/575/General-Reassessment' },
  clerk: { label: 'Clerk of the Circuit Court (deeds and land records)', href: 'https://www.madisonco.virginia.gov/219/Clerk-of-the-Circuit-Court' },
  fema: { label: 'FEMA Flood Map Service Center (official FIRM panels)', href: 'https://msc.fema.gov/portal/search' },
};
