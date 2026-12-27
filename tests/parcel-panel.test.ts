import { describe, expect, it } from 'vitest';
import { checklistHtml, notFoundHtml, suggest, summaryHtml, type Confirm, type Lot, type Rec } from '../src/scripts/parcel-panel';

const rec: Rec = { c: [-78.3, 38.4], a: 12.5 };
const confirm: Confirm = { clerk: { label: 'Circuit Court Clerk', url: 'https://example.com/clerk' } };
const captions = { lot: 'Lot checklist', parcel: 'Parcel checklist', gentle: 15 };
const lot: Lot = {
  n: 1, pin: null, mapped: null, onParcel: false, where: null, address: '1 <b>Ridge</b> Rd', price: '$100,000', acres: '12', perAcre: '$8,333 an acre',
  listed: null, url: 'https://example.com/lot', note: null, land: null, caution: null, why: null, since: null, history: ['$110,000', '$100,000'],
  checklist: [{ check: 'Perc test', known: 'Passed', ok: true, confirm: null }],
};

describe('parcel detail panel', () => {
  it('suggests close map IDs, same start first and then ignoring dashes', () => {
    const index = { '21-75': rec, '21-75A': rec, '2-175': rec };
    expect(suggest(index, '21-75')).toEqual(['21-75', '21-75A']);
    expect(suggest(index, '2175')).toEqual(['21-75', '21-75A', '2-175']);
    expect(suggest(index, '99')).toEqual([]);
  });

  it('says what was not found and escapes what was typed', () => {
    const html = notFoundHtml('<img>', ['21-75']);
    expect(html).toContain('&lt;img&gt;');
    expect(html).not.toContain('<img>');
    expect(html).toContain('href="?q=21-75"');
  });

  it('summarizes a parcel with its latest sale, whatever order the sales come in', () => {
    const sales = [{ date: '2024-05-01', price: 200000, n: 1, id: 'b' }, { date: '2022-01-01', price: 100000, n: 1, id: 'a' }];
    const html = summaryHtml({ id: '21-75', rec, lot: null, sales });
    expect(html).toContain('12.5 mapped acres');
    expect(html).toContain('last verified sale $200,000');
  });

  it('shows a lot for sale by its address, escaped', () => {
    const html = summaryHtml({ id: '21-75', rec, lot, sales: [] });
    expect(html).toContain('1 &lt;b&gt;Ridge&lt;/b&gt; Rd');
    expect(html).toContain('on the watch list');
  });

  it('marks what the open data does not answer as a question to ask', () => {
    const html = checklistHtml({ id: '21-75', rec, lot: null, sales: [] }, confirm, '/sales/', captions);
    expect(html.match(/class="is-known"/g)).toHaveLength(2); // flood zone and acreage
    expect(html).toContain('None on the parcel (FEMA map)');
    expect(html).toContain('Circuit Court Clerk');
    expect(html).toContain('<caption>Parcel checklist</caption>');
  });

  it('says how much of a parcel is gently sloped, after the flood zone, and nothing without a figure', () => {
    const html = (r: Rec, l: Lot | null = null) => checklistHtml({ id: '21-75', rec: r, lot: l, sales: [] }, confirm, '/sales/', captions);
    expect(html({ ...rec, g: 64 })).toMatch(/Flood zone[\s\S]*Slope[\s\S]*About 64% of the parcel has a slope under 15%[\s\S]*Acreage/);
    expect(html({ ...rec, g: 0 })).toContain('Almost none of the parcel');
    expect(html({ ...rec, g: 64 }, lot)).toContain('About 64% of the parcel');
    expect(html(rec)).not.toContain('Slope');
  });

  it('says how the soil map rates a parcel for septic, naming only the ratings it has', () => {
    const html = (s?: Rec['s'], l: Lot | null = null) => checklistHtml({ id: '21-75', rec: { ...rec, g: 64, s }, lot: l, sales: [] }, confirm, '/sales/', captions);
    expect(html([52, 40, 0])).toMatch(/Slope[\s\S]*Soil for septic[\s\S]*Rated 52% very limited, 40% somewhat limited, 8% not rated for[\s\S]*Acreage/);
    expect(html([0, 100, 0])).toContain('Rated all somewhat limited for');
    expect(html([0, 0, 0])).toContain('Not rated: mostly rock land or water');
    expect(html([52, 40, 0], lot)).toContain('Soil for septic');
    expect(html()).not.toContain('Soil for septic');
  });

  it("uses a lot's own checklist, adding county sales only when it has a Madison parcel", () => {
    const found = { id: '21-75', rec, lot, sales: [] };
    expect(checklistHtml(found, confirm, '/sales/', captions)).toMatch(/Perc test[\s\S]*Past sales[\s\S]*Price history/);
    expect(checklistHtml({ ...found, lot: { ...lot, pin: [-78.2, 38.6] } }, confirm, '/sales/', captions)).not.toContain('Past sales');
  });
});
