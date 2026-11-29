// Renders the 1200x630 social previews (default and one per section) to public/og/*.png from Log Cabin Scout's cabin mark.
// Run after changing the wording: `node scripts/render-og.mjs`. The PNG is committed; builds do not run this.
import { chromium } from 'playwright';
import fs from 'node:fs';

const cabin = fs.readFileSync(new URL('../public/favicon.svg', import.meta.url), 'utf8');
// One image per section; keep in sync with SECTION_IMAGES in src/lib/seo.ts.
const SECTIONS = [
  ['default', 'Local guide', 'Madison County, Virginia', 'Verified sales, market trends, growth, historic places and local history.'],
  ['sales', 'What sold', 'Madison County home and land sales', 'Every verified sale with price, acreage, date and parcel.'],
  ['market', 'Housing market', 'Madison County home values', 'Trends and how Madison compares with nearby counties.'],
  ['growth', 'Growth', 'New developments in Madison County', 'Rezonings, new neighborhoods and plans from county records.'],
  ['places', 'Historic places', 'Historic Madison County', 'Register homes, churches, mills, landmarks and log buildings.'],
  ['map', 'Map', 'Map of Madison County, Virginia', 'Historic places, communities and developments on one map.'],
  ['history', 'History', 'Madison County history', 'Population, landmarks and housing construction, with sources.'],
  ['parcels', 'Parcels', 'Madison County parcel lookup', 'Find a parcel outline and its FEMA flood zone.'],
  ['zip', 'ZIP 22727', 'Madison, Virginia 22727', 'Home values and Census estimates for the Madison ZIP.'],
];
const page = (kicker, title, sub) => `<!doctype html><html><head><meta charset="utf-8"><style>
  body { margin: 0; width: 1200px; height: 630px; display: flex; font-family: Georgia, 'Times New Roman', serif; background: #F6F0E4; color: #243E32; }
  .panel { width: 396px; background: #243E32; display: flex; align-items: center; justify-content: center; border-right: 5px solid #C7A86B; }
  .panel svg { width: 260px; height: 260px; }
  .text { flex: 1; padding: 0 64px; display: flex; flex-direction: column; justify-content: center; }
  .kicker { font: 600 26px/1.2 system-ui, sans-serif; letter-spacing: .12em; text-transform: uppercase; color: #A75139; margin: 0 0 18px; }
  h1 { font-size: ${title.length > 26 ? 64 : 76}px; line-height: 1.04; margin: 0 0 24px; }
  p { font: 400 30px/1.35 system-ui, sans-serif; margin: 0; color: #3b4a42; }
  .by { margin-top: 34px; font: 600 28px/1 system-ui, sans-serif; }
</style></head><body>
  <div class="panel">${cabin}</div>
  <div class="text">
    <div class="kicker">${kicker}</div>
    <h1>${title}</h1>
    <p>${sub}</p>
    <div class="by">A Log Cabin Scout guide</div>
  </div>
</body></html>`;
const browser = await chromium.launch();
const tab = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
for (const [name, kicker, title, sub] of SECTIONS) {
  await tab.setContent(page(kicker, title, sub));
  await tab.screenshot({ path: new URL(`../public/og/${name}.png`, import.meta.url).pathname });
  console.log(`wrote public/og/${name}.png`);
}
await browser.close();
