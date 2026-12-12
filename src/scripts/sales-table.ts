import { usd } from '../lib/figures/format';
import { activeFilterCount, apply, parseFilters, serializeFilters, totals, type SalesFilters, type SortKey, type Transaction } from '../lib/figures/sales';

/** Rows shown before "Show all", so the table stays short. */
const FIRST_ROWS = 25;

export function initSalesTable(): void {
  const form = document.getElementById('sales-filters') as HTMLFormElement | null;
  const table = document.getElementById('sales-table') as HTMLTableElement | null;
  const dataEl = document.getElementById('sales-data');
  if (!form || !table || !dataEl) return;
  const all: Transaction[] = JSON.parse(dataEl.textContent || '[]');
  const tbody = table.tBodies[0];
  const rows = new Map<string, HTMLTableRowElement>();
  for (const tr of Array.from(tbody.rows)) rows.set(tr.dataset.id!, tr);
  const empty = document.getElementById('sales-empty')!;
  const unclassified = document.getElementById('sales-unclassified');
  const types = document.getElementById('sales-types');
  const typeLinks = Array.from(types?.querySelectorAll<HTMLAnchorElement>('a[data-type]') ?? []);
  const hasClassified = all.some((sale) => sale.land_use === 'vacant' || sale.land_use === 'improved');
  const summary = document.getElementById('sales-summary')!;
  const more = document.getElementById('sales-more') as HTMLDetailsElement | null;
  const moreCount = document.getElementById('sales-more-count');
  const showAll = document.getElementById('sales-show-all');
  let expanded = false;
  showAll?.querySelector('button')?.addEventListener('click', () => { expanded = true; render(false); });

  let state: SalesFilters = parseFilters(new URLSearchParams(location.search));

  const fillForm = () => {
    const set = (n: string, v: unknown) => {
      const el = form.elements.namedItem(n) as HTMLInputElement | HTMLSelectElement | null;
      if (el) el.value = v === null || v === undefined ? '' : String(v);
    };
    set('parcel', state.parcel); set('area', state.area); set('year', state.year); set('minPrice', state.minPrice);
    set('maxPrice', state.maxPrice); set('minAcres', state.minAcres); set('maxAcres', state.maxAcres);
    const order = form.elements.namedItem('order') as HTMLSelectElement | null;
    if (order) {
      const v = `${state.sort}-${state.dir}`;
      order.value = Array.from(order.options).some((o) => o.value === v) ? v : 'date-desc';
    }
  };

  const hrefFor = (filters: SalesFilters) => {
    const query = serializeFilters(filters);
    return `${location.pathname}${query ? `?${query}` : ''}`;
  };

  const render = (updateUrl: boolean) => {
    const shown = apply(all, state);
    const frag = document.createDocumentFragment();
    const visible = new Set(shown.map((t) => t.id));
    for (const t of shown) frag.appendChild(rows.get(t.id)!);
    for (const [id, tr] of rows) if (!visible.has(id)) frag.appendChild(tr);
    tbody.appendChild(frag);
    const limit = expanded ? Infinity : FIRST_ROWS;
    const inView = new Set(shown.slice(0, limit).map((t) => t.id));
    for (const [id, tr] of rows) tr.hidden = !inView.has(id);
    const missingClassifications = Boolean(state.type) && !hasClassified;
    empty.hidden = shown.length > 0 || missingClassifications;
    if (unclassified) unclassified.hidden = !missingClassifications;
    table.dataset.type = state.type;
    for (const link of typeLinks) {
      const type = link.dataset.type as SalesFilters['type'];
      link.href = hrefFor({ ...state, type });
      if (type === state.type) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    if (showAll) {
      showAll.hidden = shown.length <= limit;
      const n = showAll.querySelector('[data-k="all"]');
      if (n) n.textContent = String(shown.length);
    }
    const hiddenActive = activeFilterCount(state);
    if (moreCount) moreCount.textContent = hiddenActive ? `(${hiddenActive} on)` : '';
    if (more && hiddenActive) more.open = true;
    const tt = totals(shown);
    const put = (k: string, v: string) => { const el = summary.querySelector(`[data-k="${k}"]`); if (el) el.textContent = v; };
    put('count', String(tt.count)); put('parcels', String(tt.parcels));
    put('total', usd(tt.total)); put('median', usd(tt.median));
    for (const th of Array.from(table.tHead!.rows[0].cells)) {
      const k = th.dataset.sort;
      if (!k) continue;
      th.setAttribute('aria-sort', k === state.sort ? (state.dir === 'asc' ? 'ascending' : 'descending') : 'none');
    }
    if (updateUrl) history.replaceState(null, '', hrefFor(state));
    document.dispatchEvent(new CustomEvent('sales:filtered', { detail: shown }));
  };

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const p = new URLSearchParams();
    for (const [k, v] of fd.entries()) if (k !== 'order' && String(v).trim()) p.set(k, String(v));
    const [sort, dir] = String(fd.get('order') || `${state.sort}-${state.dir}`).split('-');
    p.set('sort', sort); p.set('dir', dir);
    if (state.type) p.set('type', state.type);
    state = parseFilters(p);
    render(true);
  });
  form.addEventListener('change', () => form.requestSubmit());
  form.addEventListener('reset', () => {
    setTimeout(() => { state = { ...parseFilters(new URLSearchParams()) }; render(true); }, 0);
  });
  table.tHead!.addEventListener('click', (e) => {
    const th = (e.target as HTMLElement).closest<HTMLElement>('th[data-sort]');
    if (!th) return;
    const k = th.dataset.sort as SortKey;
    state = { ...state, dir: state.sort === k && state.dir === 'desc' ? 'asc' : 'desc', sort: k };
    fillForm();
    render(true);
  });

  if (types) types.hidden = false;
  fillForm();
  render(false);
}
