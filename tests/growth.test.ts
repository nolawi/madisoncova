// src/lib/figures/growth.ts (issue #117): status labels, listing order and staleness for land-use cases.
import { describe, expect, it } from 'vitest';
import { daysSince, sortCases, STALE_DAYS, STATUS_LABEL } from '../src/lib/figures/growth';
import type { Place } from '../src/lib/site/places';
import { allPlaces } from '../src/lib/site/places';

const kase = (id: string, status: string, last?: string) => ({
  id, development: { status, kind: 'x', last_checked: '2026-11-29', timeline: last ? [{ date: '2020-01-01', event: 'a' }, { date: last, event: 'b' }] : undefined },
}) as unknown as Place;

describe('growth helpers', () => {
  it('labels every status the data uses', () => {
    const used = new Set(allPlaces().flatMap((p) => p.development ? [p.development.status] : []));
    expect(used.size).toBeGreaterThan(0);
    for (const s of used) expect(STATUS_LABEL[s], s).toBeTruthy();
    expect(STATUS_LABEL['under-review']).toBe('Under review');
  });
  it('lists live proposals first, then work under way, then decided cases; newest step first within a status', () => {
    const out = sortCases([
      kase('denied', 'denied', '2026-05-01'), kase('built', 'built'), kase('old', 'proposed', '2024-01-01'),
      kase('new', 'proposed', '2026-10-01'), kase('building', 'under-construction', '2025-01-01'), kase('review', 'under-review'),
    ]);
    expect(out.map((p) => p.id)).toEqual(['new', 'old', 'review', 'building', 'built', 'denied']);
  });
  it('does not reorder the input', () => {
    const input = [kase('b', 'built'), kase('a', 'proposed')];
    sortCases(input);
    expect(input.map((p) => p.id)).toEqual(['b', 'a']);
  });
  it('counts whole days between dates and goes stale after STALE_DAYS', () => {
    expect(daysSince('2026-11-29', '2026-11-29')).toBe(0);
    expect(daysSince('2026-01-01', '2026-03-01')).toBe(59);
    expect(daysSince('2026-03-01', '2026-01-01')).toBe(-59);
    expect(STALE_DAYS).toBe(60);
  });
});
