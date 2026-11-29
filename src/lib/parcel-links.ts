// Links from a parcel map ID to this site's parcel lookup (which links to official county systems).
export const parcelLinks = (mapId: string): string =>
  `${import.meta.env.BASE_URL}parcels/?q=${encodeURIComponent(mapId)}`;

export const COUNTY_GIS = 'https://www.webgis.net/va/Madison/';
export const COUNTY_REASSESSMENT = 'https://www.madisonco.virginia.gov/575/General-Reassessment';
