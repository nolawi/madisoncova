// The homepage's "What the county allows" section.
import { fmtDay } from '../../figures/format';
import { ALLOWS } from '../../site/allows';
import { source } from '../../site/sources';

/**
 * "What the county allows": zoning minimums for the main rural districts and the steps to a building permit, from
 * src/content/allows.yaml. Every step links to its office; throws on an unknown source key.
 */
export function allowsBlock() {
  return {
    heading: ALLOWS.heading, intro: ALLOWS.intro, note: ALLOWS.note, checked: fmtDay(ALLOWS.checked),
    districts: ALLOWS.districts,
    steps: ALLOWS.steps.map((s) => ({ ...s, source: source(s.source), also: (s.also ?? []).map((k) => source(k)) })),
    ordinance: source(ALLOWS.ordinance),
    cta: { ...ALLOWS.cta, source: source(ALLOWS.cta.source) },
  };
}
