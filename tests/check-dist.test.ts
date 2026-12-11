// scripts/check-dist.mjs (issue #118) on a tiny fake build: passes a clean one, names each kind of problem.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

function dist(pages: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dist-'));
  for (const [p, body] of Object.entries(pages)) {
    fs.mkdirSync(path.dirname(path.join(dir, p)), { recursive: true });
    fs.writeFileSync(path.join(dir, p), `<html><body><main>${body}</main></body></html>`);
  }
  return dir;
}
function run(dir: string): { ok: boolean; out: string } {
  try {
    return { ok: true, out: execFileSync('node', ['scripts/check-dist.mjs', dir], { encoding: 'utf8', env: { ...process.env, PUBLIC_SITE_URL: 'https://x.test', PUBLIC_BASE_PATH: '/' }, stdio: 'pipe' }) };
  } catch (e) {
    return { ok: false, out: String((e as { stderr: string }).stderr) };
  }
}

describe('built page check', () => {
  it('passes good links, anchors and figures', () => {
    const r = run(dist({
      'index.html': '<h2 id="build">Build</h2><a href="/sales/">Sales</a> <a href="/sales/#top">Top</a> <a href="#build">Up</a> <a href="https://x.test/sales/?q=1">abs</a> <a href="https://county.example/">out</a> <a href="/og.png">img</a> 49% of land, $0.51 per $100, -2% <svg><text>$0</text></svg>',
      'sales/index.html': '<h1 id="top">Sales</h1><a href="../">Home</a>',
      'og.png': 'x',
    }));
    expect(r.out).toMatch(/3 pages|internal links/);
    expect(r.ok).toBe(true);
  });
  it('rejects a homepage jump link to a missing section', () => {
    const r = run(dist({
      'index.html': '<nav aria-label="On this page"><a href="#land-h">Land</a></nav>',
    }));
    expect(r.ok).toBe(false);
    expect(r.out).toContain('no id="land-h"');
  });
  it('fails a missing page, a missing anchor, NaN, $0 and a share over 100', () => {
    const r = run(dist({
      'index.html': '<a href="/salez/">Sales</a> <a href="/sales/#gone">x</a> Median $NaN, undefined acres, $0 tax, 140% of parcels',
      'sales/index.html': '<h1 id="top">Sales</h1>',
    }));
    expect(r.ok).toBe(false);
    for (const want of ['no built page at /salez/', 'no id="gone"', '"$NaN"', '"undefined"', '"$0"', 'share 140%']) expect(r.out).toContain(want);
  });
});
