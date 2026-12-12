// Accessibility check against a built site: `npm run build && npm run a11y`.
// Runs axe-core (WCAG 2.0/2.1/2.2 A and AA rules) on every page in light and dark mode,
// at desktop and phone width, plus keyboard checks axe cannot do (skip link, focus outline).
import { chromium, devices } from 'playwright';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { parse as parseYaml } from 'yaml';
// Pages to visit come from src/content/sections.yaml (home.test and each section's test list).
const REG = parseYaml(fs.readFileSync(new URL('../src/content/sections.yaml', import.meta.url), 'utf8'));
const REGISTRY_PAGES = [...(REG.home.test ?? ['/']), ...REG.sections.flatMap((s) => s.test ?? [])];

const require = createRequire(import.meta.url);
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const PORT = 4331;
const BASE = `http://127.0.0.1:${PORT}`;
const PAGES = REGISTRY_PAGES;
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];
const server = spawn('node_modules/.bin/astro', ['preview', '--ignore-lock', '--host', '127.0.0.1', '--port', String(PORT)], { stdio: 'ignore' });
const problems = [];
const ok = (m) => console.log('ok  ', m);

async function waitUp() {
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(BASE + '/')).ok) return; } catch { /* server not up yet */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('preview server did not start');
}

try {
  await waitUp();
  const browser = await chromium.launch();
  const modes = [
    ['desktop light', { viewport: { width: 1280, height: 900 }, colorScheme: 'light' }],
    ['desktop dark', { viewport: { width: 1280, height: 900 }, colorScheme: 'dark' }],
    ...['Pixel 7', 'iPhone 13'].flatMap((device) => ['light', 'dark'].map((colorScheme) =>
      [`${device} ${colorScheme}`, { ...devices[device], colorScheme }],
    )),
  ];
  for (const [label, opts] of modes) {
    // Force the intended theme with the picker, against the opposite OS setting.
    const theme = opts.colorScheme;
    const ctx = await browser.newContext({ ...opts, colorScheme: theme === 'dark' ? 'light' : 'dark', reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    await page.goto(BASE + '/about/data/');
    await page.getByRole('combobox', { name: 'Color theme' }).selectOption(theme);
    for (const path of PAGES) {
      await page.goto(BASE + path, { waitUntil: 'networkidle' });
      if (await page.getAttribute('html', 'data-theme') !== theme) problems.push(`${label} ${path}: saved theme did not apply`);
      if (path.startsWith('/parcels/')) await page.waitForSelector('#pr-h', { timeout: 15000 });
      if (opts.isMobile) {
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        if (overflow > 0) problems.push(`${label} ${path}: page overflows by ${overflow}px`);
      }
      await page.addScriptTag({ content: AXE });
      const res = await page.evaluate(async (tags) => {
        // eslint-disable-next-line no-undef
        const r = await axe.run(document, { runOnly: { type: 'tag', values: tags }, resultTypes: ['violations'] });
        return r.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 3).map((n) => n.target.join(' ') + ' :: ' + (n.failureSummary || '').split('\n').slice(1, 2).join('')) }));
      }, TAGS);
      for (const v of res) problems.push(`${label} ${path}: [${v.impact}] ${v.id} (${v.help})\n      ${v.nodes.join('\n      ')}`);
      if (!res.length) ok(`${label} ${path}: no axe violations`);
    }
    await ctx.close();
  }

  // Keyboard: first Tab lands on a visible skip link that moves focus to <main>; focus outline visible.
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  for (const path of PAGES) {
    await page.goto(BASE + path);
    await page.keyboard.press('Tab');
    const skip = await page.evaluate(() => {
      const a = document.activeElement;
      const r = a.getBoundingClientRect();
      return { cls: a.className, visible: r.left >= 0 && r.width > 0, outline: getComputedStyle(a).outlineStyle };
    });
    if (!/skip/.test(skip.cls) || !skip.visible) problems.push(`keyboard ${path}: first Tab is not a visible skip link`);
    if (skip.outline === 'none') problems.push(`keyboard ${path}: focused skip link has no outline`);
    await page.keyboard.press('Enter');
    const inMain = await page.evaluate(() => document.activeElement?.id === 'main');
    if (!inMain) problems.push(`keyboard ${path}: skip link does not move focus to main`);
    // Every landmark exists once.
    const lm = await page.evaluate(() => ({
      header: document.querySelectorAll('body > header').length, main: document.querySelectorAll('main').length,
      footer: document.querySelectorAll('body > footer').length, nav: document.querySelectorAll('nav[aria-label]').length,
      h1: document.querySelectorAll('h1').length, lang: document.documentElement.lang,
    }));
    if (lm.header !== 1 || lm.main !== 1 || lm.footer !== 1 || lm.nav < 1 || lm.h1 !== 1 || lm.lang !== 'en') problems.push(`landmarks ${path}: ${JSON.stringify(lm)}`);
  }
  ok('keyboard: skip link and landmarks checked on every page');
  await browser.close();
} catch (e) {
  problems.push(String(e.stack || e));
} finally {
  server.kill();
}
if (problems.length) {
  console.error(`a11y: ${problems.length} problem(s)\n  ` + problems.join('\n  '));
  process.exit(1);
}
console.log('a11y: all passed');
