// Renders the 1200x630 social previews (default and one per section) to public/og/*.png with the cabin mark and the site name.
// Run after changing the wording: `node scripts/render-og.mjs`. The PNG is committed; builds do not run this.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { parse } from 'yaml';

const cabin = fs.readFileSync(new URL('../public/favicon.svg', import.meta.url), 'utf8');
// One image per section with an `image` in src/content/sections.yaml, plus the default.
const reg = parse(fs.readFileSync(new URL('../src/content/sections.yaml', import.meta.url), 'utf8'));
const SECTIONS = [
  ['default', 'Real estate guide', 'Madison County, Virginia', 'Land, homes, sales, growth and history, each from a public record.'],
  ...reg.sections.filter((s) => s.image).map((s) => [s.key, s.image.kicker, s.image.title, s.image.sub]),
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
    <div class="by">Madison County, VA Real Estate</div>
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
