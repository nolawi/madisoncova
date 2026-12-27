// Browser test of the four maps against a built site: `npm run build && npm run maps` (#142).
// The base maps' hosts are answered here (an empty street map, a blank topo tile), so a slow or blocked tile server
// never fails a pull request; the weekly live check asks the real ones (scripts/check-live.mjs). On a failure the page
// is saved to .cache/map-failures/. PLAYWRIGHT_CHROME names a browser to use instead of Playwright's own.
import fs from 'node:fs';
import { chromium, devices } from 'playwright';
import { previewSite } from './lib/preview.mjs';

const SHOTS = '.cache/map-failures';
const PHONE = devices['Pixel 7'];
const SCREENS = [['desktop', { viewport: { width: 1280, height: 900 } }], ['phone', PHONE]];

/** Each map: the page, its container and the layers that must have something drawn in the opening view. */
const MAPS = [
  { path: '/', el: '#places-map', layers: ['mc-places', 'mc-zip-line', 'mc-town-line', 'mc-west-fill', 'ctx-park'] },
  { path: '/map/', el: '#places-map', layers: ['mc-places', 'mc-zip-line', 'mc-town-line', 'mc-west-fill', 'ctx-park'] },
  { path: '/sales/', el: '#sales-map', layers: ['mc-sold-fill', 'mc-zip-line', 'mc-town-line', 'mc-west-fill'] },
  { path: '/parcels/?q=21-75F', el: '#parcel-map', layers: ['mc-parcel-line', 'mc-sel-fill', 'mc-sel-line'] },
];

const STREETS = 'https://tiles.openfreemap.org/';
const EMPTY_STREETS = {
  version: 8, glyphs: `${STREETS}fonts/{fontstack}/{range}.pbf`,
  sources: { openmaptiles: { type: 'vector', tiles: [`${STREETS}planet/{z}/{x}/{y}.pbf`], maxzoom: 14 } },
  layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#f2f3f0' } }, { id: 'road', type: 'line', source: 'openmaptiles', 'source-layer': 'transportation' }],
};
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==', 'base64');

/** Stand in for the tile hosts. `outage`: 'all' nothing answers, 'tiles' the street style loads but its tiles do not. */
async function tileHosts(ctx, outage) {
  const cors = { 'access-control-allow-origin': '*' };
  await ctx.route(/^https:\/\/(tiles\.openfreemap\.org|basemap\.nationalmap\.gov)\//, (route) => {
    const url = route.request().url();
    if (url.includes('/fonts/')) return route.fulfill({ status: 200, headers: cors, body: '' });
    if (outage === 'all') return route.abort();
    if (url.includes('/styles/')) return route.fulfill({ json: EMPTY_STREETS, headers: cors });
    if (outage === 'tiles') return route.fulfill({ status: 503, headers: cors, body: '' });
    return url.startsWith(STREETS) ? route.fulfill({ status: 200, headers: cors, body: '' }) : route.fulfill({ contentType: 'image/png', headers: cors, body: PIXEL });
  });
}

const site = previewSite(4331);
const problems = [];
let label = '';
const need = (ok, why) => { if (!ok) throw new Error(why); };

const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROME || undefined });

/** Open a page and hand back helpers for its map. Errors on the page or the map are collected in `errors`. */
async function openMap(ctx, path, el) {
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // A tile the outage tests refuse also shows up here as a failed load; that is the browser's note, not the site's.
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) errors.push(m.text()); });
  await page.addInitScript(() => document.addEventListener('mc:map', (e) => { window.testMap = e.detail; }));
  await page.goto(site.base + path);
  await page.locator(el).scrollIntoViewIfNeeded();
  await page.waitForFunction(() => window.testMap, null, { timeout: 20_000 });
  const settled = () => page.waitForFunction(() => window.testMap.loaded() && !window.testMap.isMoving(), null, { timeout: 20_000 });
  await settled();
  return {
    page, errors, settled,
    /** Which base map is showing, from the sources it draws. */
    base: () => page.evaluate(() => { const s = window.testMap.getStyle().sources; return s.openmaptiles ? 'streets' : s.topo ? 'topo' : 'simple'; }),
    /** Wait until every layer has something drawn in view; names the ones that do not. */
    async drawn(layers) {
      const empty = () => page.evaluate((ids) => ids.filter((id) => !window.testMap.getLayer(id) || !window.testMap.queryRenderedFeatures({ layers: [id] }).length), layers);
      const until = Date.now() + 15_000;
      let left = await empty();
      while (left.length && Date.now() < until) { await page.waitForTimeout(150); left = await empty(); }
      need(!left.length, `nothing drawn for ${left.join(', ')}`);
    },
    center: () => page.evaluate(() => window.testMap.getCenter().toArray()),
    /** How many different colors the map shows on screen: a blank map has one or two. */
    async colors() {
      const png = (await page.locator(`${el} canvas`).screenshot()).toString('base64');
      return page.evaluate(async (data) => {
        const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
        const c = new OffscreenCanvas(img.width, img.height).getContext('2d');
        c.drawImage(img, 0, 0);
        const d = c.getImageData(0, 0, img.width, img.height).data, seen = new Set();
        for (let i = 0; i < d.length; i += 4 * 7) seen.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
        return seen.size;
      }, png);
    },
  };
}

/** Run one check in a fresh browser context; a failure is noted with a picture and the rest still run. */
async function check(name, { screen, theme = 'light', outage = null }, path, el, body) {
  label = `${screen[0]} ${theme} ${path}: ${name}`;
  const ctx = await browser.newContext({ ...screen[1], colorScheme: theme, reducedMotion: 'reduce' });
  await tileHosts(ctx, outage);
  try {
    const map = await openMap(ctx, path, el);
    await body(map);
    need(!map.errors.length, `errors on the page: ${map.errors.join(' | ')}`);
    console.log('ok  ', label);
  } catch (e) {
    console.error('FAIL', label, '-', e.message);
    problems.push(label);
    fs.mkdirSync(SHOTS, { recursive: true });
    await ctx.pages().at(-1)?.screenshot({ path: `${SHOTS}/${label.replace(/[^a-z0-9]+/gi, '-')}.png` }).catch(() => undefined);
  }
  await ctx.close();
}

const near = ([a, b], [x, y]) => Math.abs(a - x) < 0.01 && Math.abs(b - y) < 0.01;

try {
  await site.ready();
  for (const screen of SCREENS) {
    for (const theme of ['light', 'dark']) {
      for (const m of MAPS) {
        await check('draws', { screen, theme }, m.path, m.el, async (map) => {
          need((await map.base()) === 'streets', `opened on the ${await map.base()} base map, not streets`);
          await map.drawn(m.layers);
          const colors = await map.colors();
          need(colors > 8, `looks blank (${colors} colors)`);
        });
      }
    }
    const [places, sales, parcels] = [MAPS[1], MAPS[2], MAPS[3]];

    for (const m of [places, parcels]) {
      for (const [outage, name] of [['all', 'falls back to the simple map when the street map is down'], ['tiles', 'falls back to the simple map when its tiles fail']]) {
        await check(name, { screen, outage }, m.path, m.el, async (map) => {
          await map.page.waitForFunction(() => !window.testMap.getStyle()?.sources.openmaptiles, null, { timeout: 15_000 });
          await map.drawn(m.layers);
          map.errors.length = 0;   // MapLibre logs each tile it could not get
        });
      }
    }

    await check('switching the base map keeps the overlays', { screen }, places.path, places.el, async (map) => {
      for (const kind of ['topo', 'simple', 'streets']) {
        await map.page.locator(`${places.el} .basemap-switch select`).selectOption(kind);
        await map.page.waitForFunction((k) => { const s = window.testMap.getStyle()?.sources ?? {}; return (s.openmaptiles ? 'streets' : s.topo ? 'topo' : s.ctx ? 'simple' : '') === k; }, kind, { timeout: 15_000 });
        await map.drawn(places.layers);
      }
    });

    await check('a marker opens a popup with a link', { screen }, places.path, places.el, async (map) => {
      await map.drawn(['mc-places']);
      // The marker nearest the middle, clear of the controls in the corners.
      const at = await map.page.evaluate(() => {
        const m = window.testMap, { width, height } = m.getCanvas().getBoundingClientRect();
        const off = (p) => Math.hypot(p.x - width / 2, p.y - height / 2);
        return m.queryRenderedFeatures({ layers: ['mc-places'] }).map((f) => m.project(f.geometry.coordinates)).sort((a, b) => off(a) - off(b)).map(({ x, y }) => ({ x, y }))[0];
      });
      await map.page.locator(`${places.el} canvas`).click({ position: at });
      await map.page.locator('.maplibregl-popup a[href]').first().waitFor({ timeout: 5000 });
    });

    await check('a layer switch hides its places', { screen }, places.path, places.el, async (map) => {
      await map.drawn(['mc-places', 'mc-west-fill']);
      const boxes = map.page.locator('#layer-toggles input[type=checkbox]');
      for (const b of await boxes.all()) await b.uncheck();
      await map.page.waitForFunction(() => !window.testMap.queryRenderedFeatures({ layers: ['mc-places', 'mc-west-fill'] }).length, null, { timeout: 10_000 });
    });

    // Links into the map: a place opens its popup, a community moves the map there.
    const listed = await (await browser.newContext()).newPage();
    await listed.goto(`${site.base}/map/`);
    const target = await listed.evaluate(() => {
      const f = JSON.parse(document.getElementById('places-geo').textContent).features[0];
      const a = document.querySelector('a[data-at]');
      return { place: f.properties.id, name: f.properties.name, at: f.geometry.coordinates, community: a.closest('[id^="c-"]').id.slice(2), communityAt: a.dataset.at.split(',').map(Number) };
    });
    await listed.context().close();
    await check('a link to a place opens it', { screen }, `/map/?place=${target.place}`, places.el, async (map) => {
      need(near(await map.center(), target.at), 'the map is not at the place');
      need((await map.page.locator('.maplibregl-popup').textContent()).includes(target.name), 'the popup does not name the place');
    });
    await check('a link to a community goes there', { screen }, `/map/?community=${target.community}`, places.el, async (map) => {
      need(near(await map.center(), target.communityAt), 'the map is not at the community');
    });

    await check('filtering the sales filters the map', { screen }, sales.path, sales.el, async (map) => {
      await map.drawn(['mc-sold-fill']);
      const sold = () => map.page.evaluate(() => new Set(window.testMap.queryRenderedFeatures({ layers: ['mc-sold-fill'] }).map((f) => f.properties.tx)).size);
      const before = await sold();
      await map.page.locator('input[name=parcel]').fill('21-75F');
      await map.page.locator('input[name=parcel]').press('Enter');
      await map.page.waitForFunction(() => new Set(window.testMap.queryRenderedFeatures({ layers: ['mc-sold-fill'] }).map((f) => f.properties.tx)).size === 1, null, { timeout: 10_000 });
      need(before > 1, `only ${before} sale on the map before filtering`);
    });

    await check('looking up another parcel moves the map', { screen }, parcels.path, parcels.el, async (map) => {
      const before = await map.center();
      await map.page.locator('#parcel-q').fill('37-7K');
      await map.page.locator('#parcel-q').press('Enter');
      await map.page.waitForFunction(([x, y]) => { const c = window.testMap.getCenter(); return Math.hypot(c.lng - x, c.lat - y) > 0.005 && !window.testMap.isMoving(); }, before, { timeout: 15_000 });
      await map.drawn(parcels.layers);
    });
  }
} finally {
  await browser.close();
  site.stop();
}
console.log(problems.length ? `maps: ${problems.length} failed, pictures in ${SHOTS}/` : 'maps: all passed');
process.exit(problems.length ? 1 : 0);
