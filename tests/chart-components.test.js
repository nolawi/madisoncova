import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import ChartFrame from '../src/components/charts/ChartFrame.astro';
import Bars from '../src/components/charts/Bars.astro';
import HBars from '../src/components/charts/HBars.astro';
import Lines from '../src/components/charts/Lines.astro';
import Sparkline from '../src/components/charts/Sparkline.astro';

const props = { id: 'fixture', label: 'Madison chart', title: 'Madison County figures' };
const points = [
  { x: 2020, v: -12, flag: 'imputed' },
  { x: 2021, v: null },
  { x: 2022, v: 32, flag: 'imputed' },
];
let container;
beforeAll(async () => { container = await AstroContainer.create(); });

describe('shared charts rendered by Astro', () => {
  it('renders the frame with a named table, caption, date and source', async () => {
    const html = await container.renderToString(ChartFrame, {
      props: {
        ...props, caption: 'County sample', asOf: '2026-12-12',
        source: { name: 'Source office', url: 'https://example.com/' },
        table: { head: ['Year', 'Value'], rows: [['2020', '15'], ['2021', '20']] },
      },
      slots: { default: '<svg role="img" aria-label="County sample"></svg>' },
    });
    expect(html).toContain('aria-label="Madison County figures: data table"');
    expect(html).toContain('<th scope="row">2020</th>');
    expect(html).toContain('<th scope="row">2021</th>');
    expect(html).toContain('Source office');
    expect(html).toContain('Dec 12, 2026');
    expect(html).toContain('Show the data as a table');
  });

  it('renders accessible bars, keeps gaps out of the SVG, and places negative values below zero', async () => {
    const html = await container.renderToString(Bars, { props: { ...props, points } });
    expect(html).toContain('role="img" aria-label="Madison chart"');
    const rects = [...html.matchAll(/<rect class="vz-bar vz-flag" x="[^"]+" y="([^"]+)"[^>]+>/g)];
    const zero = Number(html.match(/<line class="vz-axis"[^>]* y1="([^"]+)"/)?.[1]);
    expect(rects).toHaveLength(2);
    expect(Number(rects[0][1])).toBeCloseTo(zero);
    expect(Number(rects[1][1])).toBeLessThan(zero);
    for (const p of points) expect(html).toContain(`<th scope="row">${p.x}</th>`);
    expect(html.match(/Dashed outline = imputed/g)).toHaveLength(1);
    expect(html).toContain('>—</td>');
  });

  it('renders horizontal bars with a zero line, named rows and flag descriptions', async () => {
    const html = await container.renderToString(HBars, { props: {
      ...props, rows: [{ label: 'Madison', v: 15, highlight: true }, { label: 'Greene', v: -8, flag: 'imputed' }, { label: 'Orange', v: null }],
    } });
    expect(html).toContain('role="img" aria-label="Madison chart"');
    expect(html).toContain('class="vz-axis"');
    expect(html).toContain('class="vz-bar-lo vz-flag"');
    expect(html).toContain('>-8 (imputed)</td>');
    expect(html).toContain('<th scope="row">Orange</th>');
    expect(html.match(/Dashed outline = imputed/g)).toHaveLength(1);
  });

  it('breaks line paths at gaps and provides the full series in the table', async () => {
    const html = await container.renderToString(Lines, { props: {
      ...props, series: [{ name: 'County', points }, { name: 'State', points: [{ x: 2020, v: 20 }, { x: 2022, v: 30 }] }],
    } });
    expect(html).toContain('role="img" aria-label="Madison chart"');
    expect(html.match(/class="vz-line" d="([^"]+)"/)?.[1]).toMatch(/^M[^LM]+M[^LM]+$/);
    expect(html).toContain('class="vz-pt vz-flag"');
    expect(html.match(/Hollow point = imputed/g)).toHaveLength(1);
    for (const p of points) expect(html).toContain(`<th scope="row">${p.x}</th>`);
    expect(html).toContain('>—</td>');
  });

  it('renders a labelled sparkline with a final point and preserves gaps', async () => {
    const html = await container.renderToString(Sparkline, { props: { points } });
    expect(html).toContain('role="img" aria-label="Trend from 2020 (-12) to 2022 (32)"');
    expect(html).toMatch(/class="vz-line" d="M[^LM]+M[^LM]+"/);
    expect(html).toContain('class="vz-pt"');
  });

  it('replaces empty charts and single-observation trends with readable states', async () => {
    const empty = await Promise.all([
      container.renderToString(Bars, { props: { ...props, points: [] } }),
      container.renderToString(HBars, { props: { ...props, rows: [{ label: 'Madison', v: null }] } }),
      container.renderToString(Lines, { props: { ...props, series: [] } }),
      container.renderToString(Sparkline, { props: { points: [] } }),
    ]);
    for (const html of empty) {
      expect(html).toContain('No data available.');
      expect(html).not.toContain('<svg');
    }
    const single = [{ x: 2020, v: 15 }];
    const line = await container.renderToString(Lines, { props: { ...props, series: [{ name: 'County', points: single }] } });
    const spark = await container.renderToString(Sparkline, { props: { points: single } });
    for (const html of [line, spark]) {
      expect(html).toContain('Only one time point is available.');
      expect(html).not.toContain('<svg');
    }
    expect(line).toContain('>15</td>');
  });

  it('uses chart CSS classes and theme tokens for SVG color', async () => {
    const css = fs.readFileSync('src/styles/charts.css', 'utf8');
    for (const selector of ['.vz-line', '.vz-bar', '.vz-pt']) {
      const escaped = selector.replace('.', '\\.');
      expect(css).toMatch(new RegExp(`${escaped}\\s*\\{[^}]*var\\(--`));
    }
    for (const name of ['Bars', 'HBars', 'Lines', 'Sparkline']) {
      const markup = fs.readFileSync(`src/components/charts/${name}.astro`, 'utf8');
      expect(markup).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    }
  });
});

it('draws many years by month: calendar spacing, gaps, dashes and a yearly table', async () => {
  const line = (name, points, highlight) => ({ name, highlight, points: points.map(([x, v]) => ({ x, v })) });
  const html = await container.renderToString(Lines, { props: {
    id: 'market-comparison', label: 'County home values', format: 'home', zero: false, monthly: true,
    series: [
      line('Page County', [['2025-01', 200000], ['2025-02', 215000]]),
      line('Madison County', [['2024-12', 180000], ['2025-01', 200000], ['2025-03', 220040]], true),
    ],
  } });
  const svg = html.slice(html.indexOf('<svg class="chart'));
  const paths = [...svg.matchAll(/class="vz-line"[^>]* d="(M[\d.,ML]+)"/g)].map(([, path]) => path);
  // The highlighted line is drawn last, on top. A missing month breaks it, and both lines share a month's x position.
  expect(paths).toHaveLength(2);
  expect(paths[1].match(/M/g)).toHaveLength(2);
  expect(paths[1]).toContain(`L${paths[0].split('L')[0].slice(1)}`);
  expect(svg).not.toContain('<circle');
  expect(html).toMatch(/<strong\b[^>]*>Madison County<\/strong>/);
  // The table has each December and the latest month of each line, rounded like every home value.
  const heads = [...html.matchAll(/<th scope="row"[^>]*>([^<]+)<\/th>/g)].map(([, h]) => h);
  expect(heads).toEqual(['Dec 2024', 'Feb 2025', 'Mar 2025']);
  expect(html).toContain('>$220,000</td>');
  expect(html).toContain('>—</td>');
});
