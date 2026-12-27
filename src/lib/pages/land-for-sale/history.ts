// A lot's price history: each step as a line, and one sentence on how far the price has moved.
import { fmtDate, usd } from '../../figures/format';

const EVENT_WORDS = { listed: 'Listed at', cut: 'Cut to', raised: 'Raised to', removed: 'Taken off the market at', relisted: 'Back on the market at' } as const;

/**
 * A lot's price history (newest last in the file) as dated lines, and a one-line summary: how far the price has come
 * down from the first asking price, and how long since it was first listed, as of the day the list was checked.
 */
export function priceHistory(steps: { date: string; event: keyof typeof EVENT_WORDS; price: number }[], price: number, asOf: string) {
  if (!steps.length) return { history: [] as string[], since: null as string | null };
  const first = steps[0];
  const months = Math.max(0, Math.round((Date.parse(asOf) - Date.parse(first.date)) / (30.44 * 86400000)));
  const drop = first.price - price;
  const age = months < 1 ? 'listed this month' : `on the market ${months} month${months === 1 ? '' : 's'}`;
  const since = drop > 0
    ? `Down ${usd(drop)} (${Math.round((drop / first.price) * 100)}%) from ${usd(first.price)} first asked; ${age}`
    : `No price change since it was listed at ${usd(first.price)}; ${age}`;
  return { history: steps.map((x) => `${fmtDate(x.date)}: ${EVENT_WORDS[x.event]} ${usd(x.price)}`), since };
}
