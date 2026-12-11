import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';

it('counts local page assets and rejects excess weight and unsized images', () => {
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'page-weight-'));
  const write = (name: string, data: string | Buffer) => fs.writeFileSync(path.join(dist, name), data);
  const check = () => spawnSync('node', ['scripts/check-weight.mjs', dist], {
    encoding: 'utf8',
    env: { ...process.env, PUBLIC_BASE_PATH: '/demo/' },
  });
  try {
    write('entry.js', 'import("./lazy.js")');
    write('lazy.js', '/* lazy */');
    write('style.css', 'body{}');
    write('photo.webp', Buffer.alloc(250_000));
    const html = '<link rel="stylesheet" href="/demo/style.css"><script src="/demo/entry.js"></script>';
    write('index.html', html + '<img src="photo.webp" width="300" height="200">');
    const good = check();
    expect(good.status).toBe(0);
    expect(good.stdout).toContain('js 29, css 6, images 250000');

    write('photo.webp', Buffer.alloc(2_000_000));
    write('index.html', html + '<img src="photo.webp">' + 'a'.repeat(100_000));
    const bad = check();
    expect(bad.status).toBe(1);
    expect(bad.stderr).toContain('photo.webp: 2000000 image bytes');
    expect(bad.stderr).toContain('needs width and height');
    expect(bad.stderr).toMatch(/index.html: \d+ html bytes/);
  } finally {
    fs.rmSync(dist, { recursive: true, force: true });
  }
});
