// Page words with figures and links in them (src/content/pages/*.md, docs/CONTENT.md "Page words"):
// `{name}` is a figure the page passes in, `[words](sales/)` a link, and backquotes mark a parcel ID or other code.

/** Figures a page fills in by name. An empty one (null or undefined) means the site has no such figure right now. */
export type Values = Record<string, string | number | null | undefined>;
interface Part { text: string; href?: string; code?: boolean }

/** Text with its figures filled in, or null when one of them is empty. A name the page doesn't pass is an error. */
export function fill(text: string, values: Values): string | null {
  let empty = false;
  const out = text.replace(/\{(\w+)\}/g, (_, name: string) => {
    if (!(name in values)) throw new Error(`Unknown figure {${name}} in "${text}". This page has: ${Object.keys(values).join(', ') || 'none'}`);
    const v = values[name];
    if (v === null || v === undefined) empty = true;
    return String(v);
  });
  return empty ? null : out;
}

/** An introduction as plain text, links and code. A sentence whose figure is empty is left out. */
export function introParts(sentences: string[], values: Values, base: string): Part[] {
  const text = sentences.map((s) => fill(s, values)).filter((s) => s !== null).join(' ');
  return text.split(/(\[[^\]]+\]\([^)]+\)|`[^`]+`)/).filter(Boolean).map((t) => {
    const link = t.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (link) return { text: link[1], href: /^(#|https:)/.test(link[2]) ? link[2] : `${base}${link[2]}` };
    return t.startsWith('`') ? { text: t.slice(1, -1), code: true } : { text: t };
  });
}
