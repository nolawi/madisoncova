// Land for sale as structured data for search engines, on the parcel lookup page.
import { HOME } from '../../data';
import type { landForSale } from './lots';

/**
 * JSON-LD for the land for sale list: an ItemList of RealEstateListing nodes, one per lot, each pointing at its
 * card on the page (`#lot-N`), placed at its parcel's center (parcels.json `c`) with a postal address, lot size and
 * list price. No `offers`: we describe other people's listings, we don't sell them (scripts/check-seo.mjs rejects
 * offers). `url` is the page's absolute URL. Null when there are no lots.
 */
export function landForSaleSchema(forSale: Pick<ReturnType<typeof landForSale>, 'heading' | 'listings' | 'checkedOn'>, url: string,
  centers: Record<string, { c?: [number, number] }> = {}) {
  if (!forSale.listings.length) return null;
  return {
    '@type': 'ItemList', '@id': `${url}#land-for-sale`, name: forSale.heading, numberOfItems: forSale.listings.length,
    itemListElement: forSale.listings.map((l) => {
      const c = l.pin ?? centers[l.parcel]?.c;
      return {
        '@type': 'ListItem', position: l.n,
        item: {
          '@type': 'RealEstateListing', '@id': `${url}#lot-${l.n}`, url: `${url}#lot-${l.n}`,
          name: `${l.address}: ${l.acres} acres for ${l.price}`,
          description: l.county
            ? `${l.acres} acres for sale at ${l.price} (${l.perAcre})${l.place ? ` near ${l.place}` : ''}, ${l.county}.`
            : `${l.acres} acres for sale at ${l.price} (${l.perAcre}), parcel ${l.parcel}, Madison County, Virginia${l.nearby ? ', just outside ZIP 22727' : ''}.`,
          ...(l.listedOn ? { datePosted: l.listedOn } : {}), dateModified: forSale.checkedOn,
          isBasedOn: { '@type': 'WebPage', url: l.url },
          about: {
            '@type': 'Place', name: l.address,
            address: { '@type': 'PostalAddress', streetAddress: l.address, addressRegion: 'VA', addressCountry: 'US',
              ...(l.county ? { ...(l.place ? { addressLocality: l.place } : {}), ...(l.zip ? { postalCode: l.zip } : {}) } : l.nearby ? {} : { addressLocality: 'Madison', postalCode: HOME.zip }) },
            ...(c ? { geo: { '@type': 'GeoCoordinates', longitude: c[0], latitude: c[1] } } : {}),
            containedInPlace: { '@type': 'AdministrativeArea', name: l.county ?? 'Madison County, Virginia' },
            additionalProperty: [
              { '@type': 'PropertyValue', name: 'Lot size', value: l.acresN, unitCode: 'ACR', unitText: 'acres' },
              { '@type': 'PropertyValue', name: 'List price', value: l.priceN, unitCode: 'USD', unitText: 'US dollars' },
              ...(l.county ? [] : [{ '@type': 'PropertyValue', propertyID: 'Madison County tax map ID', name: 'Parcel', value: l.parcel }]),
            ],
          },
        },
      };
    }),
  };
}
