// Renders the default 1200x630 social preview to public/og/default.png from Log Cabin Scout's cabin mark.
// Run after changing the wording: `node scripts/render-og.mjs`. The PNG is committed; builds do not run this.
import { chromium } from 'playwright';
import fs from 'node:fs';

const cabin = fs.readFileSync(new URL('../public/favicon.svg', import.meta.url), 'utf8');
const html = `<!doctype html><html><head><meta charset="utf-8"><style>
  body { margin: 0; width: 1200px; height: 630px; display: flex; font-family: Georgia, 'Times New Roman', serif; background: #F6F0E4; color: #243E32; }
  .panel { width: 396px; background: #243E32; display: flex; align-items: center; justify-content: center; border-right: 5px solid #C7A86B; }
  .panel svg { width: 260px; height: 260px; }
  .text { flex: 1; padding: 0 64px; display: flex; flex-direction: column; justify-content: center; }
  .kicker { font: 600 26px/1.2 system-ui, sans-serif; letter-spacing: .12em; text-transform: uppercase; color: #A75139; margin: 0 0 18px; }
  h1 { font-size: 76px; line-height: 1.02; margin: 0 0 24px; }
  p { font: 400 30px/1.35 system-ui, sans-serif; margin: 0; color: #3b4a42; }
  .by { margin-top: 34px; font: 600 28px/1 system-ui, sans-serif; }
</style></head><body>
  <div class="panel">${cabin}</div>
  <div class="text">
    <div class="kicker">Local guide</div>
    <h1>Madison County, Virginia</h1>
    <p>Verified sales, market trends, parcels, flood zones and local history.</p>
    <div class="by">A Log Cabin Scout guide</div>
  </div>
</body></html>`;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await page.setContent(html);
await page.screenshot({ path: new URL('../public/og/default.png', import.meta.url).pathname });
await browser.close();
console.log('wrote public/og/default.png');
