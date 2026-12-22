// Facts from src/content/facts.yaml, resolved against the place records they cite. Pure, so unit tests can import it.
import { officialLabel, officialUrl, placePath, type Place } from './places';

export type FactEntry = { id: string; text: string; county?: string; place?: string; source?: { name: string; url: string } };
export type Fact = {
  id: string; text: string;
  /** County next door (FIPS); undefined for Madison. */
  county?: string;
  /** Link inside the site (relative to the base), when the fact is about a place. */
  href?: string; link?: string;
  /** Where the fact comes from. */
  sourceName: string; sourceUrl: string;
};

/** Resolve facts in file order. Throws if a fact cites a place that is missing or not verified. */
export function resolveFacts(entries: FactEntry[], places: Place[]): Fact[] {
  const byId = new Map(places.map((p) => [p.id, p]));
  return entries.map((f) => {
    if (f.source) return { id: f.id, text: f.text, county: f.county, sourceName: f.source.name, sourceUrl: f.source.url };
    const p = byId.get(f.place ?? '');
    if (!p) throw new Error(`src/content/facts.yaml: fact ${f.id} cites unknown place ${f.place}`);
    if (p.status !== 'verified') throw new Error(`src/content/facts.yaml: fact ${f.id} cites ${p.id}, which is not verified`);
    return { id: f.id, text: f.text, county: f.county, href: placePath(p), link: p.name, sourceName: officialLabel(p), sourceUrl: officialUrl(p) };
  });
}
