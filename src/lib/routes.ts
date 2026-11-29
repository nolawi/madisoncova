// Sections that have shipped: every section listed in src/content/sections.yaml.
import { SECTIONS } from './sections';

export const READY = new Set<string>(SECTIONS.map((s) => s.path));
