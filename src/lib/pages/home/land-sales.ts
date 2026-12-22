// The homepage's verified land sales: the county, ZIP 22727 and the land toward the Blue Ridge side by side.
import { z } from 'astro/zod';
import type { Dataset } from '../../data';
import { readYaml } from '../../data/files';
import { fmtDate, fmtN, usd } from '../../figures/format';
import { landSaleHighlights } from '../../figures/land-sales';
import { pricePerAcre } from '../../figures/sales';
import { source } from '../../site/sources';

const landSalesText = z.string().min(1);
const landSalesCopy = readYaml('src/content/home-land-sales.yaml', z.object({
  heading: landSalesText, county: landSalesText, zip: landSalesText, focus: landSalesText, latest: landSalesText,
  count: landSalesText, median: landSalesText, thin: landSalesText, empty: landSalesText, browse: landSalesText,
  source: landSalesText, coverage: landSalesText, limitations: landSalesText, unknown: landSalesText,
}));

export function homeLandSales(
  base: string,
  sales: Dataset<'sales'>,
  areas: Parameters<typeof landSaleHighlights>[1],
  span: string,
) {
  const copy = landSalesCopy;
  const headings = { '': copy.county, zip: copy.zip, west: copy.focus };
  const scopes = landSaleHighlights(sales.transactions, areas).map((scope) => ({
    area: scope.area,
    heading: headings[scope.area],
    href: `${base}sales/?${scope.query}`,
    count: fmtN(scope.count),
    hasSales: scope.count > 0,
    median: scope.median === null ? null : usd(scope.median),
    latest: scope.latest.map((sale) => {
      const perAcre = pricePerAcre(sale);
      return {
        date: fmtDate(sale.date),
        acres: sale.total_acreage !== null && sale.acreage_complete ? `${sale.total_acreage.toLocaleString('en-US')} ac` : '—',
        price: usd(sale.price),
        perAcre: perAcre !== null && perAcre > 0 ? usd(perAcre) : null,
      };
    }),
  }));
  return { copy, scopes, source: source('salesData'), span };
}
