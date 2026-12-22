// Shared by the browser checks (smoke.mjs, a11y.mjs): the pages to visit and a local server for the built site.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { parse } from 'yaml';

// Pages to visit come from src/content/sections.yaml (home.test and each section's test list).
const registry = parse(fs.readFileSync(new URL('../../src/content/sections.yaml', import.meta.url), 'utf8'));
export const REGISTRY_PAGES = [...(registry.home.test ?? ['/']), ...registry.sections.flatMap((s) => s.test ?? [])];

/** Serve dist/ on a port. Call `ready()` before the first page and `stop()` at the end, whatever happened. */
export function previewSite(port) {
  const base = `http://127.0.0.1:${port}`;
  const server = spawn('node_modules/.bin/astro', ['preview', '--ignore-lock', '--host', '127.0.0.1', '--port', String(port)], { stdio: 'ignore' });
  return {
    base,
    stop: () => server.kill(),
    async ready() {
      for (let i = 0; i < 60; i++) {
        try { if ((await fetch(base + '/')).ok) return; } catch { /* server not up yet */ }
        await new Promise((r) => setTimeout(r, 500));
      }
      throw new Error('preview server did not start');
    },
  };
}
