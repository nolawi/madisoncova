// The homepage's "Latest in Madison County" strip: the next or latest county step, the latest sale and home value.
import type { Dataset } from '../../data';
import { fmtDate, fmtDay, homeValue, monthYear, pct, usd } from '../../figures/format';
import { latestSale, olderThanMonths, type growthTracker } from '../../figures/hub';
import { placePath } from '../../site/places';

/** One line of the "Latest" strip: a kicker, a linked lead and the rest of the sentence. */
interface Latest { kicker: string; href: string; link: string; rest: string }

/** A sentence without its closing period, to go inside a longer line. */
export const sentence = (s: string) => s.replace(/\.$/, '');

export function latestLines({ base, today, tracker, sales, madison }: {
  base: string; today: string; tracker: ReturnType<typeof growthTracker>; sales: Dataset<'sales'> | null;
  madison: Dataset<'market_county'>['series'][string]['trailing'] | null;
}): Latest[] {
  const last = sales ? latestSale(sales.transactions) : null;
  const latest: Latest[] = [];
  if (tracker[0]) {
    latest.push({ kicker: tracker[0].upcoming ? 'Coming up' : 'Latest county record', href: `${base}${placePath(tracker[0].place)}`,
      link: tracker[0].place.name, rest: `: ${fmtDay(tracker[0].date)}, ${sentence(tracker[0].event)}.` });
  }
  if (madison) {
    latest.push({ kicker: 'Typical home value', href: `${base}market/`, link: homeValue(madison.latest_value),
      rest: ` in ${monthYear(madison.latest_month)}, ${pct(madison.change_1y?.pct)} over the past year.` });
  }
  // The county's verified sale list can be years old (#153): then the sale goes after the current home value,
  // is labeled as the latest county-verified sale and says why nothing newer is shown.
  if (last) {
    const stale = olderThanMonths(last.date!, today);
    const sale = { kicker: stale ? 'Latest county-verified sale' : 'Latest recorded sale', href: `${base}sales/`, link: usd(last.price),
      rest: ` for ${last.total_acreage ? `${Math.round(last.total_acreage * 10) / 10} acres` : 'a property'}, recorded ${fmtDate(last.date)}.`
        + (stale ? ' It is the newest sale on the county\'s published verified-sales list; the county has not posted a newer list.' : '') };
    if (stale) latest.push(sale);
    else latest.splice(tracker[0] ? 1 : 0, 0, sale);
  }
  return latest;
}
