import { apply, DEFAULT_FILTERS, pricePerAcre, serializeFilters, type SalesFilters, type Transaction } from './sales';

const MIN_MEDIAN_SALES = 5;

export function landSaleHighlights(
  transactions: Transaction[],
  areaTags: Record<string, { ar: string }> | undefined,
) {
  const tagged = transactions.map((sale) => ({ ...sale, ar: areaTags?.[sale.id]?.ar }));
  const areas: SalesFilters['area'][] = areaTags ? ['', 'zip', 'west'] : [''];
  return areas.map((area) => {
    const filters = { ...DEFAULT_FILTERS, type: 'land' as const, area };
    const sales = apply(tagged, filters);
    const prices = sales.map(pricePerAcre).filter((price): price is number => price !== null && price > 0).sort((a, b) => a - b);
    const middle = Math.floor(prices.length / 2);
    const median = prices.length < MIN_MEDIAN_SALES ? null
      : prices.length % 2 ? prices[middle] : (prices[middle - 1] + prices[middle]) / 2;
    return {
      area,
      query: serializeFilters(filters),
      count: sales.length,
      median,
      latest: sales.filter((sale) => sale.date !== null).slice(0, 5),
    };
  });
}
