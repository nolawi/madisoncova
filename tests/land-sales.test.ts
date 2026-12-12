import { expect, it } from 'vitest';
import { load } from '../src/lib/data';
import { landSaleHighlights } from '../src/lib/figures/land-sales';

it('uses the same Land filters as the sales table and requires five usable prices for a median', () => {
  const sample = load('sales')!.transactions[0];
  const vacant = Array.from({ length: 7 }, (_, index) => ({
    ...sample,
    id: String(index),
    date: `2024-12-0${index + 1}`,
    land_use: 'vacant',
    total_acreage: 10,
    acreage_complete: index !== 6,
    price: 100_000 + index * 10_000,
  }));
  const sales = [...vacant, { ...sample, id: 'improved', land_use: 'improved' }, { ...sample, id: 'unknown', land_use: 'unknown' }];
  const tags = Object.fromEntries(vacant.map(({ id }, i) => [id, { ar: i < 3 ? 'west' : i < 6 ? 'east' : 'other' }]));
  const [county, zip, focus] = landSaleHighlights(sales, tags);
  expect([county.query, zip.query, focus.query]).toEqual(['type=land', 'area=zip&type=land', 'area=west&type=land']);
  expect([county.count, zip.count, focus.count]).toEqual([7, 6, 3]);
  expect([county.median, zip.median, focus.median]).toEqual([12_500, 12_500, null]);
  expect(county.latest.map(({ id }) => id)).toEqual(['6', '5', '4', '3', '2']);
  expect(landSaleHighlights(sales, undefined)).toHaveLength(1);
  expect(landSaleHighlights(sales.slice(-2), tags).every((scope) => scope.count === 0)).toBe(true);
});
