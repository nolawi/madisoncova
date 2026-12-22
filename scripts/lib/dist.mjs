// The built site, as the check:* scripts read it: where it is, which address it was built for, and its pages.
import fs from 'node:fs';
import path from 'node:path';

export const DIST = process.argv[2] || 'dist';
/** The public address the build was made for (same PUBLIC_* env as the build), without a trailing slash. */
export const site = (process.env.PUBLIC_SITE_URL || 'https://madison-va-watch.invalid').replace(/\/$/, '');
export const basePath = process.env.PUBLIC_BASE_PATH || '/';

/** Every file under a path (which may itself be a file); none when it does not exist. */
export function walk(p) {
  if (!fs.existsSync(p)) return [];
  if (fs.statSync(p).isFile()) return [p];
  return fs.readdirSync(p).flatMap((name) => walk(path.join(p, name)));
}

/** The built HTML pages: file path, path inside dist, source, and whether it only redirects. No build is an error. */
export function builtPages() {
  const files = walk(DIST).filter((f) => f.endsWith('.html'));
  if (!files.length) throw new Error(`No built pages in ${DIST}: run \`npm run build\` first.`);
  return files.map((file) => {
    const html = fs.readFileSync(file, 'utf8');
    return { file, rel: path.relative(DIST, file), html, redirect: /http-equiv="refresh"/.test(html) };
  });
}
