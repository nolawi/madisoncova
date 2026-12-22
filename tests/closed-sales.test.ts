import { describe, expect, it } from 'vitest';
import { load } from '../src/lib/data';
import { soldByMonth } from '../src/lib/figures/closed-sales';

const month = (m: string, sold: number, median: number | null) => ({ month: m, sold, median });

describe('homes sold by month', () => {
  it('totals each year, marks an unfinished one and hides medians from few sales', () => {
    const full = Array.from({ length: 12 }, (_, i) => month(`2025-${String(i + 1).padStart(2, '0')}`, i === 0 ? 9 : 10, 400000));
    const t = soldByMonth({ meta: { dataset: 'closed_sales' }, months: [...full, month('2026-01', 12, 385000)] })!;
    expect(t.years).toEqual([{ year: '2026', sold: 12, through: '2026-01' }, { year: '2025', sold: 119, through: null }]);
    expect(t.rows[0]!.cells).toEqual([{ sold: 12, median: 385000 }, { sold: 9, median: null }]);
    expect(t.rows[1]!.cells).toEqual([null, { sold: 10, median: 400000 }]);
  });
  it('covers 2025 in the published data', () => {
    expect(load('closed_sales')!.months.filter((m) => m.month.startsWith('2025'))).toHaveLength(12);
  });
  it('returns null without data', () => expect(soldByMonth(null)).toBeNull());
});
