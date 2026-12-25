// The homepage's "What the county allows" section.
import { fmtDay, usdRound } from '../../figures/format';
import { ALLOWS } from '../../site/allows';
import { source } from '../../site/sources';

/**
 * "What the county allows": zoning minimums for the main rural districts and the steps to a building permit, from
 * src/content/allows.yaml. Every step links to its office; throws on an unknown source key. The permit fees of the
 * example house are added up from the steps (#144).
 */
export function allowsBlock() {
  const total = ALLOWS.steps.reduce((sum, s) => sum + (s.fee?.amount ?? 0), 0);
  return {
    heading: ALLOWS.heading, intro: ALLOWS.intro, note: ALLOWS.note, checked: fmtDay(ALLOWS.checked),
    districts: ALLOWS.districts,
    steps: ALLOWS.steps.map((s) => ({ ...s, source: source(s.source), also: (s.also ?? []).map((k) => source(k)) })),
    fees: {
      summary: ALLOWS.fees.summary.replace('{total}', usdRound(total)),
      sources: ALLOWS.fees.sources.map((k) => source(k)), checked: fmtDay(ALLOWS.fees.checked),
    },
    ordinance: source(ALLOWS.ordinance),
    cta: { ...ALLOWS.cta, source: source(ALLOWS.cta.source) },
  };
}
