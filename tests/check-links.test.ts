// scripts/check-links.mjs (issue #112) against a local server: reports dead and moved links, skips the rest.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import type http from 'node:http';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { localServer, tempFiles } from './lib/local';

const run = promisify(execFile);
let server: http.Server;
let origin = '';

beforeAll(async () => {
  ({ server, origin } = await localServer((req, res) => {
    const routes: Record<string, [number, Record<string, string>?]> = {
      '/ok': [200],
      '/head-refused': [req.method === 'HEAD' ? 405 : 200],
      '/gone': [410],
      '/same-host': [301, { location: '/ok' }],
      '/other-host': [301, { location: origin.replace('127.0.0.1', 'localhost') + '/ok' }],
      '/busy': [503],
    };
    const [status, headers] = routes[req.url ?? ''] ?? [404];
    res.writeHead(status, headers).end();
  }));
});
afterAll(() => { server.close(); });

async function check(dir: string) {
  const out = path.join(dir, 'report.md');
  const env = { ...process.env, PUBLIC_SITE_URL: 'https://site.test', LINK_CHECK_PAUSE_MS: '0', LINK_CHECK_TIMEOUT_MS: '5000' };
  const { stdout } = await run('node', ['scripts/check-links.mjs', dir, '--out', out], { env });
  return { stdout, report: fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : null };
}

describe('external link check', () => {
  it('reports dead links and links that moved host, with the file each is in', async () => {
    const dir = tempFiles({
      'dist/index.html': `<a href="${origin}/ok">a</a> <a href="${origin}/gone">b</a> <a href="${origin}/other-host">c</a>`
        + ' <a href="https://site.test/sales/">own site</a> <a href="/sales/">internal</a>',
      'content/sources.yaml': `a: { url: "${origin}/missing" }\nb: ${origin}/head-refused\nc: ${origin}/same-host\nd: ${origin}/busy\n`
        + 'z: { url: "https://www.zillow.com/homedetails/1_zpid/" }\n',
    });
    const { stdout, report } = await check(dir);
    expect(stdout).toMatch(/Checked 8 external links on 2 hosts: 2 dead, 1 moved to another host, 1 could not be checked, 1 checked by shape only/);
    expect(report).toContain(`| ${origin}/gone | HTTP 410 | \`${path.join(dir, 'dist/index.html')}\` |`);
    expect(report).toContain(`| ${origin}/missing | HTTP 404 | \`${path.join(dir, 'content/sources.yaml')}\` |`);
    expect(report).toMatch(/## Moved to another host[\s\S]*\/other-host \| redirects to http:\/\/localhost:/);
    expect(report).not.toMatch(/head-refused|same-host|zillow|site\.test/);
    expect(report).toContain('1 other link could not be checked');
  }, 30_000);

  it('writes no report, and removes an old one, when every link works', async () => {
    const dir = tempFiles({ 'a.json': JSON.stringify({ url: `${origin}/ok` }), 'report.md': 'old' });
    const { stdout, report } = await check(dir);
    expect(stdout).toMatch(/Checked 1 external links on 1 hosts: 0 dead/);
    expect(report).toBeNull();
  }, 30_000);
});
