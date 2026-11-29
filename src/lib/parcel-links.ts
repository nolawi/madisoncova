// Link from a parcel map ID to this site's parcel lookup.
export const parcelLinks = (mapId: string): string =>
  `${import.meta.env.BASE_URL}parcels/?q=${encodeURIComponent(mapId)}`;
