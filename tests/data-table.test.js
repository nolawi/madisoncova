// The shared table (src/components/DataTable.astro, #280): every page passes columns and rows, never table markup.
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import DataTable from '../src/components/DataTable.astro';

let container;
beforeAll(async () => { container = await AstroContainer.create(); });
const render = async (props) => (await container.renderToString(DataTable, { props })).replace(/ data-astro-[a-z-]+="[^"]*"/g, '');
const columns = [{ label: 'County' }, { label: 'Homes sold in 2026', short: 'Sold', num: true }];

describe('shared table', () => {
  it('names the table, labels cells for phones and marks our row', async () => {
    const html = await render({ id: 'cap', caption: 'Homes sold', stack: true, columns, rows: [{ focus: true, cells: ['Madison', 0] }] });
    expect(html).toContain('aria-labelledby="cap"');
    expect(html).toContain('<caption id="cap">Homes sold</caption>');
    expect(html).toContain('<th scope="col" class="num">Homes sold in 2026</th>');
    expect(html).toContain('<tr class="is-focus"><th scope="row">Madison</th><td class="num" data-label="Sold">0</td></tr>');
  });
  it('leaves phone labels out when rows are not stacked', async () => {
    expect(await render({ label: 'Homes', columns, rows: [{ cells: ['Madison', 1] }] })).not.toContain('data-label');
  });
  it('shows links, badges and small text in a cell', async () => {
    const html = await render({ label: 'Homes', columns, rows: [{ cells: [{ text: 'Greene', href: '/x/' }, { text: 5, note: '(2 sales)', below: '± 3', belowBadge: { text: 'use caution', kind: 'warn' } }] }] });
    expect(html).toContain('<a href="/x/">Greene</a>');
    expect(html).toContain('5 <span class="stat-label">(2 sales)</span>');
    expect(html).toContain('<div class="stat-label">± 3 <span class="badge warn">use caution</span></div>');
  });
  it('fails when a row does not match the columns', async () => {
    await expect(render({ label: 'Homes', columns, rows: [{ cells: ['Madison'] }] })).rejects.toThrow('1 cells for 2 columns');
  });
  it('is used for every table except the ones with their own behavior', () => {
    // Sorting and filters; two groups of rows; a highlighted row of its own.
    const own = ['DataTable.astro', 'sales/index.astro', 'RegionalDrive.astro', 'RegionalCompare.astro'];
    const files = ['src/pages', 'src/components'].flatMap((d) => fs.readdirSync(d, { recursive: true }).map((f) => path.join(d, String(f)))).filter((f) => f.endsWith('.astro'));
    const extra = files.filter((f) => !own.some((o) => f.endsWith(o)) && /<table\b/.test(fs.readFileSync(f, 'utf8')));
    expect(extra, 'use src/components/DataTable.astro (docs/CONTENT.md, "Tables")').toEqual([]);
  });
});
