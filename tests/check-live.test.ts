// scripts/check-live.mjs (issue #111) against a local server: waits for the build stamp, then checks the key pages.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const run = promisify(execFile);
let server: http.Server;
let origin = '';
/** Responses by path; tests change them. build.txt flips to the new SHA after a few polls. */
let pages: Record<string, [number, string]> = {};
let buildPolls = 0;

const healthy = (): Record<string, [number, string]> => ({
  '/': [200, '<!doctype html><html lang="en">'],
  '/sitemap-index.xml': [200, '<sitemapindex xmlns="x">'],
  '/robots.txt': [200, 'User-agent: *\nAllow: /\n'],
  '/sales/': [200, '<html>'],
  '/parcels/': [200, '<html><form id="parcel-form">'],
  '/data/parcel-index.json': [200, '{"a":1}'],
});

beforeAll(async () => {
  server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    if (url.pathname === '/build.txt') {
      buildPolls += 1;
      res.writeHead(200).end(buildPolls >= 3 ? 'abc1234def\n' : 'old0000\n');
      return;
    }
    const [status, body] = pages[url.pathname] ?? [404, 'not found'];
    res.writeHead(status).end(body);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => { server.close(); });

async function check(...args: string[]) {
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'live-')), 'report.md');
  const env = { ...process.env, LIVE_SITE_URL: origin, LIVE_CHECK_POLL_MS: '10', LIVE_CHECK_WAIT_MS: '2000' };
  try {
    const { stdout } = await run('node', ['scripts/check-live.mjs', ...args, '--out', out], { env });
    return { code: 0, stdout, report: null };
  } catch (e) {
    const err = e as { code: number; stdout: string };
    return { code: err.code, stdout: err.stdout, report: fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : null };
  }
}

describe('live site check', () => {
  it('waits until the site serves the new build, then passes when every page is up', async () => {
    pages = healthy();
    buildPolls = 0;
    const { code, stdout } = await check('--sha', 'abc1234def');
    expect(code).toBe(0);
    expect(stdout).toContain('Waiting for build abc1234');
    expect(stdout).toContain('Live site serves build abc1234.');
    expect(stdout).toContain('7 things');
    expect(stdout).toContain(': 0 failed.');
  });

  it('fails when the new build never arrives', async () => {
    pages = healthy();
    buildPolls = -1e9;
    const { code, report } = await check('--sha', 'abc1234def');
    expect(code).toBe(1);
    expect(report).toMatch(/build\.txt \| still not build abc1234 after \d+ min \(last: old0000\)/);
  });

  it('reports missing pages, wrong content and a robots.txt that blocks crawlers', async () => {
    pages = healthy();
    delete pages['/sales/'];
    pages['/parcels/'] = [200, '<html>maintenance</html>'];
    pages['/robots.txt'] = [200, 'User-agent: *\nDisallow: /\n'];
    const { code, report } = await check();
    expect(code).toBe(1);
    expect(report).toContain('found 3 problems');
    expect(report).toContain(`| ${origin}/sales/ | HTTP 404 |`);
    expect(report).toContain(`| ${origin}/parcels/ | HTTP 200 but no \`parcel-form\` in the response |`);
    expect(report).toContain(`| ${origin}/robots.txt | blocks all crawlers`);
  });
});
