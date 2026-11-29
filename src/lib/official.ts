// Official and primary sources per section, from src/content/sections.yaml (`sources` and each section's `official`).
import { REGISTRY, SECTIONS, sourcesFor, type SourceDef } from './sections';

export type OfficialLink = SourceDef;

/** Sources by section key ('' = homepage). */
export const OFFICIAL: Record<string, OfficialLink[]> = {
  '': REGISTRY.home.official.map((k) => REGISTRY.sources[k]),
  ...Object.fromEntries(SECTIONS.map((s) => [s.key, s.official.map((k) => REGISTRY.sources[k])])),
};

/** Official links for a path relative to the base. */
export const officialFor = (rel: string): OfficialLink[] => sourcesFor(rel);
