# Changing content

The site is a hub, not a pile of pages. Content is data: edit a file under `src/content/` or `data/manual/`, run the
checks, open a pull request. Every file is checked against a schema, so a mistake fails CI with the file and field named.

Do not add files under `src/pages/`. `tests/pages-guard.test.ts` lists the allowed ones; a new page needs the owner's
agreement.

## Rules for words

- Restate facts in our own words. Never copy text, photos or estimates from Zillow or other sites; link instead.
- No forecasts, guarantees or claims the figures don't show. What the site is for, and what belongs on it, is at the top
  of the [README](../README.md).
- The focus area (ZIP 22727, the countryside toward the Blue Ridge) is never called "west of town" in visitor-facing
  text (`tests/wording.test.ts`). The `west` area id stays.
- Hand-entered facts carry `checked: YYYY-MM-DD` (`last_checked` on developments). CI fails on a missing or future
  date. What to re-check and when: the upkeep calendar in `docs/OPERATIONS.md`.

## Search phrases (one per page)

Each page aims at one search phrase so pages don't compete. Keep the phrase in the page's title, description
and main heading when you edit them; `scripts/check-seo.mjs` fails if the homepage or parcel page title loses it.

| Page | Phrase |
| --- | --- |
| Homepage (`src/content/pitch.yaml`) | Madison County, VA real estate and land for sale |
| `/parcels/` (land for sale list and lookup) | Madison County, VA land for sale (3 to 20 acres) |
| `/sales/` | Madison County home and land sales |
| `/market/` | Madison County, Virginia housing market |
| `/zip/22727/` | Madison, VA 22727 |
| `/permits/` | Madison County, VA building permits |
| `/growth/`, `/history/`, `/map/` | Madison County growth, history, map |

Link to the land for sale list with words that say what it is ("land for sale in Madison County"), not "see lots".

## Files

The comment at the top of each YAML file explains its fields. This table only says what each file is for.

| File | What it controls |
|---|---|
| `src/content/sections.yaml` | the words shared by all four maps (`maps`), notices such as "Not available yet" (`notices`), and the site map: menu, breadcrumbs, homepage hub, footer, sharing image (`npm run og` after changing `image`), each section's `official` sources |
| `src/content/sources.yaml` | every outside link, once, by key. Pages refer to keys; a URL typed into a page fails `tests/sources.test.ts`. |
| `src/content/pitch.yaml` | homepage title, description, heading and the "Why build here" block. Its figures are computed. |
| `src/content/home.yaml` | words for the homepage's vacant land sales, population, and broadband and schools blocks. The broadband and school facts carry one `checked` date. |
| `src/content/regional-drive.yaml` | "Drive times to cities and park entrances" on the ZIP page, and its tile on the homepage. The minutes are computed. |
| `src/content/land.yaml` | the land section after the pitch: words and source keys only; figures from `src/lib/figures/land.ts` |
| `src/content/build.yaml` | "What gets built here": words and up to six example estates, re-checked monthly |
| `src/content/land-for-sale.yaml` | "Land for sale now: 3 to 20 acres" in the land section and on `/parcels/`: search links, and lots entered by hand each month. The build fails on a lot outside the acreage range or the area. |
| `src/content/growth-nearby.yaml` | "Growth next door" on `/growth/`: projects in Greene and Rappahannock from their county records, with the date of each document. Population and new-house figures are computed. |
| `src/content/allows.yaml` | zoning minimums and permit steps, restated from the county ordinance with section numbers. Re-check when it is amended. Permit fees are re-checked each July. |
| `src/content/downtown.yaml` | the downtown auction parcels (by tax map ID; buyers not named) and the Madison Market concept. |
| `src/content/checklist.yaml` | the "Before you buy" list on `/parcels/`, each item pointing at a source key |
| `src/content/facts.yaml` | one-sentence facts for `/history/`, about three per county |
| `src/content/captions.yaml` | every chart and table caption, and chart titles, by id ("Captions" below) |
| `src/content/pages/**/*.md` | page words: `title`, `description`, `heading`, `intro` and `related` links ("Page words" below). A new `history/<slug>.md` with `article: true` and `sources` publishes at `/history/<slug>/` with no code. |
| `data/manual/compare.yaml` | yearly county tax rates (from Virginia Tax), Madison's own rate by year (`home_tax`, from the county; add the new year each spring) and the points used for distances |
| `data/manual/top-sales.yaml` | "Highest sales": how many to show, Zillow links, and extra sales with their public record |
| `data/manual/areas.yaml` | the focus area: ZIP, center point, areas (`town`, `west`, `east`, `other`) and distance bands. Run `python3 -m pipeline.areas` after editing. |
| `data/manual/places/*.yaml` | places and growth cases (below). Run `python3 -m pipeline.places` after editing. |

To reorder the homepage, edit `home.order` in `src/content/sections.yaml`. Include each block once and keep the map in the first two positions. Edit `home.jumps` to change the links under the homepage introduction.

## Page words

Every page's words (the top, the headings and notes of each part, and the related links) are in one file under `src/content/pages/`: `market.md`, `sales.md`,
`growth.md`, `places.md`, `map.md`, `parcels.md`, `zip.md`, `permits.md`, `history/` and `about/`. The homepage's are in
`src/content/pitch.yaml`.

- `intro` is a list of sentences. Links are `[words](market/)` or `[words](#sold-h)`; backquotes mark a parcel ID.
- `{name}` is a figure the page fills in, such as `{count}`. A sentence whose figure is missing is left out. To offer a
  new figure, add it to the page's `getPage('...', { ... })` line.
- `sections` holds the parts of the page by id: `heading`, `text`, a small `note`, and a list of `items`. The page or its
  component reads one with `section('metro')`, or `section('metro', { month })` to pass more figures.
- Links to outside sources use the key from `sources.yaml`: `[county GIS](source:gis)`. `**words**` is bold.
- A note never repeats the caption or the source line.
- `related` paths must be sections or pages listed in `src/content/sections.yaml`.

## Places and growth cases

One record per place: historic homes, churches, landmarks, wineries, communities and land-use cases. The validator
explains any field it rejects; the rules that matter most:

- `id` is `mcva-` plus a slug and never changes once published (Log Cabin Scout links to it). Rename with `name`.
- `location.precision`: `exact` only for public places, `community` for every private home, farm and barn, `withheld`
  for archaeological sites or when no reliable location exists.
- `status: verified` only after checking a primary source (DHR, NPS, county records). Add new sources to `SOURCES.md`.
- Growth cases cite county records only (Board, Planning Commission, review committee packets); news is a lead, not a
  citation. Name businesses and public bodies, never private individuals. The weekly agenda watch opens an
  "Agenda watch" issue when new agendas mention land-use keywords.

## Tables

Pages list the columns and the rows; `DataTable` writes the heading row, phone labels and alignment. To add a column,
add one entry to `columns` and one value to each row's `cells`. A row that doesn't match the columns fails the build.

```astro
<DataTable id="sold-cap" caption={captionFor('nearby-sold')} stack
  columns={[{ label: 'County' }, { label: 'Homes sold in 2026', short: 'Sold', num: true }]}
  rows={rows.map((r) => ({ focus: r.home, cells: [r.name, { text: r.sold, note: '(so far)' }] }))} />
```

A cell is a value, or an object with `text` and any of `href`, `badge`, `note` (small, same line) and `below` (small, next
line). `stack` turns rows into labeled blocks on phones; use it for tables wider than three columns.

## Charts

Each chart takes plain rows or points from its page's loader and is drawn by a shared component in
`src/components/charts/`: `Bars`, `Lines`, `HBars` or `Sparkline`. They share a frame (`ChartFrame.astro`) with the title,
caption, source line and a "Show the data as a table" list.

- Titles and captions are in `src/content/captions.yaml`, by chart id ("Captions" below).
- Colors are the `--s1` to `--s5` tokens in `src/styles/theme.css`, in that order, checked for color blindness and contrast.
- Estimated, imputed, partial and unusual values are flagged on the point and explained in the caption by the component.
- For many years by month (the home value chart), pass `monthly` to `Lines`: dashed lines with no point marks, a gap at a
  missing month, up to eight lines, and a table of Decembers and the latest month.

## Captions

A caption says what is measured, where, and for which period, in one sentence. Add a second short sentence only for a
limit that changes how to read the figure. The source and its date go on the source line, never in the caption. When the
heading already says it all, pass the caption as the table's `label`, which only screen readers get.

Every caption under a chart and above a table is in `src/content/captions.yaml`, by id. A component reads one with
`captionFor('id', { month })`, which fills in `{month}`; an unknown id or an empty figure fails the build.
`tests/captions.test.ts` fails when a caption is typed into a component, or when one in the file is not used.

## Code: where things go

| You want to | Put it in |
|---|---|
| read a published dataset | a schema in `src/lib/data/schemas.ts`, read with `load(name)` |
| compute a figure | a pure function in `src/lib/figures/`, with a test in `tests/` |
| show something on a page | the page's loader in `src/lib/pages/`; the page only renders it |
| change or add a homepage section | its loader in `src/lib/pages/home/` (one file per larger section), put together in `src/lib/pages/home.ts` |
| change how lots for sale are shown | `src/lib/pages/land-for-sale/` |
| change what building permits show, on any page | `src/lib/pages/permits.ts` (charts and tables), `src/components/permits/`; counts in `figures/permits.ts`, costs in `figures/build-cost.ts` |
| add a table, or a column to one | `src/components/DataTable.astro` with a list of columns and rows ("Tables" above) |
| add a chart | rows from the loader, words in `src/content/captions.yaml`, a shared chart component ("Charts" above) |
| add a color | a token in `src/styles/theme.css`, with its dark value written in both dark-mode blocks |
| change how something looks | the file for that part of the site in `src/styles/` (below) |
| add a data source | see `docs/OPERATIONS.md` |

### Styles

`src/styles/site.css` only lists the files, in order. Later files can override earlier ones, so a rule for one page goes
in that page's file and a rule every page shares goes in one of the first five.

| File | What it styles |
|---|---|
| `theme.css` | colors for light and dark, page defaults |
| `layout.css` | header, menu, breadcrumbs, headings, footer |
| `parts.css` | cards, badges, notices, source notes, forms, buttons |
| `tables.css` | every table, and how tables stack on phones |
| `charts.css` | charts |
| `maps.css` | maps, layer switches, map keys |
| `sales.css` | the sales list and highest sales cards |
| `lots.css` | land for sale cards and their checklist |
| `parcels.css` | the parcel lookup |
| `places.css` | growth cases, communities, history lists |
| `home.css` | homepage sections |

CI fails if `src/lib` test coverage drops below the floors in `vitest.config.ts`.
