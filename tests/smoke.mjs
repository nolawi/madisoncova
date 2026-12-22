// Browser smoke test against a built site: `npm run build && npm run smoke`.
// Desktop + mobile, keyboard filters, URL persistence, empty state, map, source links.
import { chromium, devices } from 'playwright';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { parse as parseYaml } from 'yaml';
// Pages to visit come from src/content/sections.yaml (home.test and each section's test list).
const REG = parseYaml(fs.readFileSync(new URL('../src/content/sections.yaml', import.meta.url), 'utf8'));
const REGISTRY_PAGES = [...(REG.home.test ?? ['/']), ...REG.sections.flatMap((s) => s.test ?? [])];
// The parcel page is exercised in detail above; sales has its own checks too.
const PAGES = process.env.SMOKE_PAGES ? process.env.SMOKE_PAGES.split(',') : REGISTRY_PAGES.filter((p) => !p.startsWith('/parcels/'));

const PORT = 4329;
const BASE = `http://127.0.0.1:${PORT}`;
const shots = process.env.SMOKE_SHOTS || '';
const server = spawn('node_modules/.bin/astro', ['preview', '--ignore-lock', '--host', '127.0.0.1', '--port', String(PORT)], { stdio: 'ignore' });
const fail = (m) => { console.error('FAIL', m); server.kill(); process.exit(1); };
const ok = (m) => console.log('ok  ', m);

async function waitUp() {
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(BASE + '/')).ok) return; } catch { /* server not up yet */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  fail('preview server did not start');
}

try {
  await waitUp();
  const browser = await chromium.launch();
  const errors = [];
  for (const [label, opts] of [['desktop', { viewport: { width: 1280, height: 900 } }], ['mobile', devices['Pixel 7']]]) {
    const ctx = await browser.newContext(opts);
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(`${label}: ${e.message}`));
    // Record the first theme application during document parsing, before paint on reload.
    await page.addInitScript(() => {
      const observer = new MutationObserver(() => {
        const theme = document.documentElement?.dataset.theme;
        if (theme) {
          document.documentElement.dataset.initialTheme = theme;
          document.documentElement.dataset.themeReadyState = document.readyState;
          observer.disconnect();
        }
      });
      observer.observe(document, { attributes: true, attributeFilter: ['data-theme'], subtree: true });
    });
    await page.goto(`${BASE}/history/`);
    await page.emulateMedia({ colorScheme: 'dark' });
    const theme = page.getByRole('combobox', { name: 'Color theme' });
    const root = page.locator('html');
    if (await theme.inputValue() !== 'auto') fail(`${label}: initially follows device theme`);
    await page.locator('.brand').focus();
    await page.keyboard.press('Tab');
    if (!(await theme.evaluate((el) => el === document.activeElement))) fail(`${label}: theme picker is not keyboard reachable`);
    await theme.selectOption('light');
    if (await root.getAttribute('data-theme') !== 'light') fail(`${label}: explicit light theme`);
    await theme.selectOption('dark');
    if (await root.getAttribute('data-theme') !== 'dark') fail(`${label}: explicit dark theme`);
    await page.goto(`${BASE}/history/construction/`);
    if (await theme.inputValue() !== 'dark') fail(`${label}: theme preference lost on navigation`);
    await page.reload();
    if (await root.getAttribute('data-initial-theme') !== 'dark' || await root.getAttribute('data-theme-ready-state') !== 'loading') {
      fail(`${label}: saved dark theme was not applied while parsing the document`);
    }
    const darkBackground = await root.evaluate((el) => getComputedStyle(el).getPropertyValue('--bg'));
    await theme.selectOption('auto');
    if (await root.getAttribute('data-theme') !== null) fail(`${label}: Auto still forces a theme`);
    await page.reload();
    if (await theme.inputValue() !== 'auto' || await root.evaluate((el) => getComputedStyle(el).getPropertyValue('--bg')) !== darkBackground) {
      fail(`${label}: Auto does not follow the device after reload`);
    }

    const blocked = await browser.newContext({ ...opts, colorScheme: 'dark' });
    const blockedPage = await blocked.newPage();
    blockedPage.on('pageerror', (e) => errors.push(`${label}, blocked storage: ${e.message}`));
    await blockedPage.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Storage blocked', 'SecurityError'); } });
    });
    await blockedPage.goto(`${BASE}/history/`);
    const blockedPicker = blockedPage.getByRole('combobox', { name: 'Color theme' });
    if (await blockedPicker.inputValue() !== 'auto'
      || await blockedPage.locator('html').evaluate((el) => getComputedStyle(el).getPropertyValue('--bg')) !== darkBackground) {
      fail(`${label}: blocked storage should still follow the device`);
    }
    await blockedPicker.selectOption('light');
    if (await blockedPage.getAttribute('html', 'data-theme') !== 'light') fail(`${label}: blocked storage should allow a temporary choice`);
    await blocked.close();
    await page.emulateMedia({ colorScheme: 'light' });
    ok(`${label}: theme picker supports Auto, persists and applies before paint; blocked storage is safe`);

    await page.goto(`${BASE}/sales/`);
    const h1 = await page.textContent('h1');
    if (!/Madison County, Virginia/.test(h1)) fail('sales h1');
    const first = await page.locator('#sales-table tbody tr:not([hidden])').count();
    if (first !== 25) fail(`${label}: first view shows ${first} rows, want 25`);
    if (await page.isVisible('input[name=minPrice]')) fail(`${label}: More filters should start closed`);
    await page.click('#sales-show-all button');
    const total = await page.locator('#sales-table tbody tr:not([hidden])').count();
    if (total < 100) fail(`${label}: only ${total} rows`);
    if (await page.isVisible('#sales-show-all')) fail(`${label}: Show all still visible`);
    ok(`${label}: 25 rows first, then all ${total} sales; More filters start closed`);

    // Keyboard: focus parcel field via Tab order, type, submit with Enter.
    await page.locator('input[name=parcel]').focus();
    await page.keyboard.type('21-75F');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => location.search.includes('parcel=21-75F'));
    const rows = page.locator('#sales-table tbody tr:not([hidden])');
    if ((await rows.count()) !== 1) fail(`${label}: parcel search should give 1 row`);
    const txt = await rows.first().textContent();
    if (!txt.includes('$2,396,000') || !txt.includes('21-24B')) fail('seven-parcel sale row');
    ok(`${label}: parcel search finds the 7-parcel $2,396,000 sale as one row`);

    // URL persistence: reload keeps filter.
    await page.reload();
    if ((await page.inputValue('input[name=parcel]')) !== '21-75F') fail('filter not restored from URL');
    if ((await rows.count()) !== 1) fail('filtered rows after reload');
    ok(`${label}: filters persist in the URL`);

    await page.goto(`${BASE}/sales/?area=zip`);
    for (const type of ['land', 'homes']) {
      await page.locator(`#sales-types a[data-type="${type}"]`).click();
      await page.locator(`#sales-types a[data-type="${type}"][aria-current="page"]`).waitFor();
      const params = new URL(page.url()).searchParams;
      if (params.get('type') !== type || params.get('area') !== 'zip') fail(`${label}: sale type lost its area`);
    }
    await page.locator('#sales-types a[data-type=""]').click();
    await page.locator('#sales-types a[data-type=""][aria-current="page"]').waitFor();
    if (new URL(page.url()).searchParams.has('type')) fail(`${label}: All still has a sale type`);
    ok(`${label}: sale type tabs preserve the area and update the URL`);

    // Empty state.
    await page.goto(`${BASE}/sales/?minPrice=999999999`);
    if (!(await page.isVisible('#sales-empty'))) fail('empty state hidden');
    if (!(await page.isVisible('input[name=minPrice]'))) fail('More filters should open when one of them is set');
    if ((await page.textContent('[data-k=count]')) !== '0') fail('count not zero');
    ok(`${label}: empty result shows message and zero totals`);

    // Sorting remains available when the compact layout hides the header buttons.
    await page.goto(`${BASE}/sales/`);
    const priceSort = page.locator('th[data-sort=price] button');
    if (label === 'desktop') {
      await priceSort.focus();
      await page.keyboard.press('Enter');
    } else {
      if (await priceSort.isVisible()) fail('mobile: clipped header sort button should be hidden');
      await page.selectOption('select[name=order]', 'price-desc');
    }
    if ((await page.getAttribute('th[data-sort=price]', 'aria-sort')) !== 'descending') fail('sort aria');
    ok(`${label}: the visible sort control updates aria-sort`);

    // Breadcrumbs (issue #9): Home > What sold, current page marked.
    const crumbs = await page.locator('nav[aria-label=Breadcrumb] li').allTextContents();
    if (crumbs.join('|') !== 'Home|What sold') fail(`${label}: breadcrumbs ${crumbs.join('|')}`);
    if ((await page.getAttribute('nav[aria-label=Breadcrumb] li:last-child a', 'aria-current')) !== 'page') fail('breadcrumb aria-current');
    ok(`${label}: breadcrumbs match the page`);

    // Source link + provenance present.
    const src = await page.getAttribute('.provenance a', 'href');
    if (!src?.includes('madisonco.virginia.gov')) fail('source link');
    ok(`${label}: county source link present`);

    if (label === 'desktop') {
      await page.waitForSelector('#sales-map canvas', { timeout: 15000 });
      ok('desktop: map canvas rendered');
    }

    // Maps open on ZIP 22727 with its outline drawn and the town in view (#143, part of #142).
    const TOWN = [-78.2586, 38.3794];
    for (const [path, sel] of [['/', '#places-map'], ['/map/', '#places-map'], ['/sales/', '#sales-map']]) {
      if (path === '/sales/' && label !== 'desktop') continue;
      const mp = await ctx.newPage();
      await mp.goto(`${BASE}${path}`);
      await mp.locator(sel).scrollIntoViewIfNeeded();
      await mp.waitForSelector(`${sel}[data-view]`, { timeout: 20000 });
      const [w, s, e, n] = (await mp.getAttribute(sel, 'data-view')).split(',').map(Number);
      if (!(w < TOWN[0] && TOWN[0] < e && s < TOWN[1] && TOWN[1] < n)) fail(`${label} ${path}: map does not show the town (${w},${s},${e},${n})`);
      // Framed on its start box (data-bounds): one side fits it closely. That box is ZIP 22727 (about 0.30 by 0.24
      // degrees; the county 0.35 by 0.35), and on the homepage the ZIP grown to take in every lot for sale, so lots
      // over the county line near Sperryville and Stanardsville are in view too. The whole box must be in view.
      const [bw, bs, be, bn] = (await mp.getAttribute(sel, 'data-bounds')).split(',').map(Number);
      if (path !== '/' && (be - bw > 0.34 || bn - bs > 0.28)) fail(`${label} ${path}: start box is not ZIP 22727 (${bw},${bs},${be},${bn})`);
      // The frame's padding is in pixels, so its size in degrees grows with the box: allow 0.04 degrees or 12%.
      const slack = (side) => Math.max(0.04, side * 0.12);
      if (e - w > (be - bw) + slack(be - bw) && n - s > (bn - bs) + slack(bn - bs)) fail(`${label} ${path}: map does not open framed on its start box (${(e - w).toFixed(2)} by ${(n - s).toFixed(2)} degrees)`);
      const tol = 0.005;
      if (!(w <= bw + tol && s <= bs + tol && e >= be - tol && n >= bn - tol)) fail(`${label} ${path}: start box not fully in view (${w},${s},${e},${n})`);
      if ((await mp.getAttribute(sel, 'data-focus')) !== '1') fail(`${label} ${path}: ZIP 22727 outline not drawn`);
      // Zooming all the way out stops at about Virginia, never the whole US.
      if (path === '/') {
        await mp.evaluate((s) => { const el = document.querySelector(s); el.dataset.view = ''; }, sel);
        const out = mp.locator(`${sel} .maplibregl-ctrl-zoom-out`);
        // The button turns disabled at the cap, so a click that cannot land just ends the loop.
        for (let i = 0; i < 20; i++) { if (!(await out.click({ timeout: 2000 }).then(() => true, () => false))) break; await mp.waitForTimeout(300); }
        await mp.waitForFunction((s) => document.querySelector(s).dataset.view, sel, { timeout: 15000 });
        await mp.waitForTimeout(800);
        const [w2, , e2] = (await mp.getAttribute(sel, 'data-view')).split(',').map(Number);
        if (e2 - w2 > 12) fail(`${label} ${path}: map zooms out past Virginia (${(e2 - w2).toFixed(1)} degrees wide)`);
      }
      await mp.close();
    }
    ok(`${label}: maps open on ZIP 22727 (homepage: and every lot for sale) with its outline and the town in view`);

    // The homepage map sits right under the headline, before the pitch (#171).
    {
      const hp = await ctx.newPage();
      await hp.goto(`${BASE}/`);
      const [mapTop, pitchTop, vh] = await hp.evaluate(() => [document.getElementById('places-map').getBoundingClientRect().top, document.getElementById('pitch-h').getBoundingClientRect().top, innerHeight]);
      if (!(mapTop < pitchTop)) fail(`${label}: homepage map is not above the pitch`);
      const mapLimit = label === 'desktop' ? 1 : 1.5;
      if (mapTop >= vh * mapLimit) fail(`${label}: homepage map starts ${Math.round(mapTop)}px down, beyond ${mapLimit} screens`);
      for (const id of ['pitch-h', 'land-h', 'build-h', 'downtown-h', 'allows-h']) {
        const section = hp.locator(`section[aria-labelledby="${id}"]`);
        const disclosure = section.locator(':scope > details:not(.home-details-muted)');
        const height = await section.evaluate((el) => el.getBoundingClientRect().height);
        if (label === 'mobile' && height > 1000) fail(`${id}: collapsed homepage section is ${Math.round(height)}px tall`);
        if (await disclosure.evaluate((el) => el.open)) fail(`${id}: details start open`);
        await disclosure.locator('summary').first().press('Enter');
        if (!(await disclosure.evaluate((el) => el.open))) fail(`${id}: details did not open from the keyboard`);
      }
      const cards = await hp.locator('.hub-grid > section').evaluateAll((items) => items.map((el) => el.getAttribute('aria-labelledby')));
      if (cards.join('|') !== 'sold-h|market-h|growth-h|parcels-h|broadband-h|schools-h|population-h|history-h|places-h') fail('homepage hub order');
      await hp.close();
    }
    ok(`${label}: homepage map is above the pitch, within 1.5 screens`);
    if (shots) await page.screenshot({ path: `${shots}/sales-${label}.png`, fullPage: false });

    // Parcel lookup (Release 3): known parcel, sale link, flood text; unknown parcel suggestions.
    await page.goto(`${BASE}/parcels/?q=21-75f`);
    await page.waitForSelector('#pr-h', { timeout: 15000 });
    const card = await page.textContent('#parcel-result');
    if (!card.includes('Parcel 21-75F') || !card.includes('$2,396,000') || !/acres/.test(card)) fail('parcel card');
    if (!/FEMA|flood/i.test(card)) fail('flood text');
    await page.waitForSelector('#parcel-map canvas', { timeout: 15000 });
    ok(`${label}: parcel lookup shows acreage, flood indication, sale and map`);
    if (shots) await page.screenshot({ path: `${shots}/parcel-${label}.png`, fullPage: !!process.env.SMOKE_FULL });
    await page.fill('#parcel-q', '21-75');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => /No parcel|Parcel 21-75/.test(document.getElementById('parcel-result').textContent));
    ok(`${label}: partial parcel ID handled`);
    await page.goto(`${BASE}/parcels/?q=ZZ-999`);
    await page.waitForSelector('#parcel-result .notice');
    ok(`${label}: unknown parcel shows a clear message`);

    // Lots for sale: the panel opens the top pick by default; "Open" on another card shows that lot in the same panel.
    await page.goto(`${BASE}/parcels/`);
    await page.waitForSelector('#pr-h', { timeout: 15000 });
    const lots = page.locator('button[data-lot-parcel]');
    if ((await lots.count()) < 2) fail('lot list');
    if ((await lots.first().getAttribute('aria-pressed')) !== 'true') fail('top pick open by default');
    const second = lots.nth(1);
    const name = (await second.locator('xpath=ancestor::li').locator('.lot-name').textContent()).trim();
    await second.click();
    await page.waitForFunction((n) => document.getElementById('pr-h')?.textContent.includes(n), name);
    if ((await second.getAttribute('aria-pressed')) !== 'true' || (await lots.first().getAttribute('aria-pressed')) !== 'false') fail('one lot open at a time');
    if ((await page.locator('.lot-showing:visible').count()) !== 1 || !(await page.textContent('#parcel-showing')).includes(name)) fail('open lot marked on its card and on the panel');
    if (!(await page.textContent('#parcel-check')).includes('Buyer checklist')) fail('lot checklist in the panel');
    if (!new URL(page.url()).search.startsWith('?lot=')) fail('lot in the URL');
    if (label === 'mobile' && !(await page.isVisible('#parcel-back'))) fail('back to the lot list on phones');
    ok(`${label}: opening a lot shows it, its checklist and map in the one panel`);

    // Horizontal overflow check on mobile.
    if (label === 'mobile') {
      const over = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      if (over) fail('mobile horizontal page scroll');
      ok('mobile: no horizontal page scroll');
    }
    for (const path of PAGES) {
      const r = await page.goto(BASE + path);
      if (!r || r.status() !== 200) fail(`${path} status ${r?.status()}`);
      if (label === 'mobile' && await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) fail(`${path} mobile overflow`);
      if (shots) await page.screenshot({ path: `${shots}/${label}${path.replaceAll('/', '_') || '_home'}.png`, fullPage: !!process.env.SMOKE_FULL });
    }
    ok(`${label}: ${PAGES.length} other pages load`);
    await ctx.close();
  }
  if (errors.length) fail(`page errors: ${errors.join(' | ')}`);
  await browser.close();
  console.log('smoke: all passed');
} catch (e) {
  fail(e.stack || e);
} finally {
  server.kill();
}
