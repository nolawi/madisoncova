# Adding or changing content

The site is a hub, not a pile of pages. Content is data: edit a file under `src/content/` or `data/manual/`, run
the checks, open a pull request. Do not add files under `src/pages/` (see "No new pages" below).

Every file below is checked against a schema at build or test time. A mistake fails CI with the file and field
named in the error.

Hand-entered facts say when they were last compared with their source: `checked: YYYY-MM-DD` (a development's
`last_checked`). CI fails on a missing, unreadable or future date (`tests/checked.test.ts`), and the weekly refresh
PR lists any older than 45 days for listing facts (`build.yaml`) or 180 days for the rest (`scripts/checked_dates.py`).

## Sections (`src/content/sections.yaml`)

One entry per section. It drives the top menu, breadcrumbs, the homepage hub, the footer, the sharing image, the
"Official sources" list and the pages the smoke and accessibility checks visit (`src/lib/site/sections.ts`).

- Rename a section: change `name`, `nav` or `crumb`.
- Show an official source on a section: add the source to `sources.yaml`, then list its key in the section's `official`.
- Change a sharing image: edit `image`, then run `npm run og` and commit `public/og/`.

## Sources and outside links (`src/content/sources.yaml`)

Every official source and outside link the site shows lives here once, by key: `name`, `url` (https), `note`,
and an optional longer `label`. Pages, the "Official sources" asides, Dataset structured data and link lists
(`lists`) refer to keys through `src/lib/site/sources.ts`, so a URL never appears twice. An unknown key, a
repeated URL or a URL typed into a page fails `tests/sources.test.ts`.

## Places and growth cases (`data/manual/places/*.yaml`)

Every place the site describes (historic homes, churches, mills, log buildings, landmarks, wineries, communities
and land-use cases) is one record. After editing, run `python3 -m pipeline.places`, which validates the records
and writes `data/published/places.json`. CI fails if the YAML and the JSON are out of step.

**IDs.** `id` is `mcva-` plus a lowercase slug, for example `mcva-hebron-lutheran-church`. Once published an ID
never changes or gets reused: Log Cabin Scout and outside links point at it. To rename a place, change `name`.

**Where a place shows.** Historic places have no page of their own. Each is an entry on `/places/` (anchor
`#<id without mcva->`) and on the map, and its name links to its official record: `website` if set, otherwise
the Virginia DHR register page for `register.dhr_id`, otherwise its first source. Old `/places/<slug>/` URLs
redirect to the entry (`astro.config.mjs`). Land-use cases have a page at `/growth/<slug>/`.

| Field | Required | Notes |
|---|---|---|
| `id` | yes | see above |
| `name` | yes | |
| `type` | yes | historic-home, farm, barn, mill, church, school, civic, district, archaeological, landmark, log-structure, community, park, winery, vineyard, brewery, development |
| `era` | no | free text ("ca. 1798", "1840s") |
| `access` | yes | public, private, restricted (archaeology), mixed (districts) |
| `location` | yes | see location rules |
| `register` | no | `dhr_id`, `vlr`, `nrhp` (dates), `nrhp_ref`, `nhl` |
| `summary` | yes | 1 to 3 sentences in our own words; never copied text |
| `tags`, `collections` | no | collections group records for pages (the file's `meta.collection` is added automatically) |
| `sources` | yes | each: `title`, `url` (https), `accessed` (YYYY-MM-DD), `reuse` (terms in a few words) |
| `status` | yes | verified, needs-check |
| `website`, `links` | no | official site (used as the place's link); internal links (`label`, `href`) |
| `development` | developments only | `status`, `kind`, `case`, `acres`, `units`, `megawatts`, `applicant` (business names only), `tax_map`, `timeline` (`date`, `event`, `body`, `url`), `last_checked`, `scope` |

**Location rules.** `location.precision` is one of:
- `exact`: a public place at its real point. Needs `lat`, `lon` and `source` (for example "USGS GNIS feature 1467905").
- `approximate`: near, not at, the place (a campus, a district corner). Needs `source`. Private places at this
  precision are rounded to two decimals (about 1 km) when published.
- `community`: shown at the USGS GNIS point of a named community (`community: Wolftown`). Use it for every
  private home, farm and barn.
- `withheld`: not mapped. Always used for archaeological sites, and when no reliable location exists.

The validator rejects exact points for private or restricted places, archaeological sites with any location,
unknown communities, and points outside the county.

**Growth cases** come from county records only (Board, Planning Commission and review committee agenda packets).
News is a lead, never the citation. Business and public applicants are named; private individuals are not. The
weekly agenda watcher (`pipeline/agenda_watch.py`) opens an "Agenda watch" issue when new agendas mention
land-use keywords; a person then updates `developments.yaml`.

**Adding a place:** find it in a primary source (DHR register page and nomination, NPS, county records, ABC
licence), add it with sources and `status: verified` only after checking, run
`python3 -m pipeline.places && python3 -m pytest -q pipeline/tests/test_places.py`, and record any new source in
`SOURCES.md`.

## Homepage pitch (`src/content/pitch.yaml`) and comparisons (`data/manual/compare.yaml`)

The homepage's words: its `title` and `description` (search results), `h1` and `lede`, then the "Why build in
Madison" block: heading, intro, the label for the communities list, button (label and https link) and the
not-financial-advice note. Its figures are computed from published data, so they update with every refresh: the
focus-area tiles from `src/lib/figures/areas.ts` (acres and large tracts toward the Blue Ridge, price per acre there,
shown only with at least 5 sales), then the county comparisons from `src/lib/figures/invest.ts`.
Keep the words factual: no forecasts, guarantees or claims the figures don't show.

`compare.yaml` holds the yearly real estate tax rates per county (update once a year from Virginia Tax) and the
points used for straight-line distances.

## Focus area (`data/manual/areas.yaml`)

The site's focus is ZIP 22727, weighted to the countryside west of the Town of Madison (#48). On the site that area is called "toward the
Blue Ridge", never "west of town" (#180, kept by `tests/wording.test.ts`); the `west` id stays. `areas.yaml` defines
the ZIP, the center point, four areas (`town`, `west`, `east`, `other`, in that order) and the distance bands in
miles. `pipeline/areas.py` tags every parcel, verified sale and community with its area, band and miles from the
center and writes `data/published/areas.json`, with totals per area and band in `summary`. Figures for
the `west` area should come from that file, not from new geometry in site code. After editing the YAML, run
`python3 -m pipeline.areas`; CI fails if the YAML and the JSON are out of step. The ZIP and town outlines are in
`data/published/areas.geojson` (served at `/data/areas.geojson`) and are rebuilt only for a new Census vintage
(`docs/OPERATIONS.md`). Estimated drive minutes to the town (`data/published/drive.json`, built by
`pipeline/drive_times.py`) feed the homepage communities line and "Minutes from town" on the ZIP page; they are
labeled as estimates everywhere they show.

## Highest sales (`data/manual/top-sales.yaml`)

The "Highest sales" cards on `/sales/` and the homepage show the top verified county sales by price (`count`) and mark
those at or above `highlight`. Each card links to Zillow's sold-homes search for the county. To link a sale to its own
Zillow page, add it under `zillow`, keyed by its deed instrument as `YEAR-NUMBER` (the Record column in the sales
table). Link only: never copy Zillow photos, descriptions or estimates. A high-value sale missing from the county's
list goes under `extra`, with its public record as `source`; it joins the ranking and shows that source on its card.

## Land toward the Blue Ridge (`src/content/land.yaml`)

The homepage section right after the pitch: acres west of town in ZIP 22727, the share in tracts of 25 and 100
acres or more, the median price per acre for 25 acres or more, and the land by tract size beside the county's
verified sales of each size. Every figure is computed by `landBlock()` in `src/lib/pages/land.ts` from
`landBySize()` in `src/lib/figures/land.ts`; the YAML holds only the words, the source keys and `checked`. The market
page links here instead of repeating the table.

## What gets built here (`src/content/build.yaml`)

The homepage section making the case for building and investing in the county. Its two figures (new homes
permitted per year since 2018, and the declared construction cost per new home) are computed from the Census
permits data (`src/lib/figures/build.ts`). The file holds the words and up to six example estates: address,
`status` (`for-sale` or `sold`), price, date, acres, square feet, year built, a note in our own words, an optional
`place` id it mentions and its Zillow property page. Restate those few facts and update `checked` when you re-check
them. Never copy Zillow photos, descriptions or estimates. Give each example its county tax map ID in `parcel` (the
listing's parcel number, "38 16B" written 38-16B): the card then says whether it is west of town, shows its estimated
drive to town and links the parcel lookup, and west-of-town examples are listed first. The weekly refresh opens a
"Re-check estate listings" issue once `checked` is more than 30 days old (`scripts/listing_check.py`). `lcs` is
the one line sending readers who want a log home to Log Cabin Scout.

## Downtown (`src/content/downtown.yaml`)

"Downtown Madison is changing": the 2026 auction of three downtown parcels, public facts only, each keyed by its
tax map ID (the card shows mapped acres and links the parcel lookup) and its auction listing in `sources.yaml`.
Buyers are not named. `market` is the published Madison Market concept for the building (madisonmarket.co,
which names tax maps 39A-16 and 39A-13), restated with its source; update it when the concept changes or opens.
`land` holds the words around a price-per-acre table (under 5 and 5 to 25 acres, ZIP 22727) by distance from town
and by side of town, computed by `nearTownPerAcre` in `src/lib/figures/areas.ts`; medians need 5 sales. The weekly agenda watch flags any
county agenda naming these parcels ("downtown auction parcels" in `pipeline/agenda_watch.py`).

## What the county allows (`src/content/allows.yaml`)

The homepage section after "What gets built here": zoning minimums for a house in the C-1, A-1 and R-1 districts
and the steps to a building permit, restated in our own words from the county zoning ordinance with the section
numbers. Each step names its office by a key in `sources.yaml`. When the ordinance is amended, re-check the rows
against Municode and update `checked`. Keep it a summary that sends readers to the county, never legal advice.

## Buyer's checklist (`src/content/checklist.yaml`)

The "Before you buy" list on `/parcels/`: one question per item (`check`, `detail`), each pointing at an official
source by its key in `sources.yaml`. An unknown key fails the build.

## Charts (`src/components/charts/`, words in `src/content/charts.yaml`)

Every chart except the main home value chart (`LineChart` in `MarketPanel`) uses one shared set: `Bars` (one bar per
year or month), `Lines` (one to four series over years or months), `HBars` (labelled comparisons, one row can be
highlighted) and `Sparkline` (a small trend for a stat tile). Each wraps its SVG in `ChartFrame`: an optional title,
a caption with source and date, and a "show the data as a table" alternative (`table={false}` when the page already
has the table). The geometry, number formats (`num`, `usd`, `usdk`, `pct`, `spct`) and axis ticks are pure functions
in `src/lib/figures/charts.ts`, tested in `tests/charts.test.ts`; the components only draw.

To add a chart: have the page's loader return plain points (`{ x: 2024, v: 51, flag?: 'imputed' }`) or rows
(`{ label, v, highlight? }`), put its title and caption in `src/content/charts.yaml` under a new id, read them with
`chartWords(id)`, and render the component. A flagged point (`imputed`, `estimated`, `outlier`, `partial`) gets a
dashed outline or a hollow point and a caption note, the same everywhere. Colors are the `--s1`..`--s4` tokens in
`src/styles/site.css`, in that fixed order, with their own light and dark values checked for color-blind separation
and 3:1 contrast; never pick a chart color by hand.

## Light and dark

The site follows the device's light or dark setting until a visitor uses the header toggle. The choice is saved in
`localStorage` as `mc-theme` and set as `data-theme` on `<html>` by an inline script at the top of
`src/layouts/Base.astro`, before the page paints. Colors are tokens on `:root` in `src/styles/site.css`; each dark value
is written twice, under `@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) }` and under
`:root[data-theme="dark"]`. A new token or dark override needs both, or the toggle and the device setting disagree.
Maps draw their colors once, so switching theme on a page with a map reloads it. `npm run a11y` checks every page in
both themes.

## Facts (`src/content/facts.yaml`)

One sentence per fact, in our own words. Cite it with `place:` (the id of a verified place record, which supplies
the link and source) or `source: { name, url }`. The first three appear on the homepage after the live Census and
permit figures; all of them are on `/history/` under "Did you know?", in file order.

## Written pages (`src/content/pages/`)

Every page's words live in Markdown: frontmatter holds `title` (20 to 110 characters), `description` (70 to 160),
`heading`, `summary` (the card text on its section page), `order` and `related` links; the body is the page's
introduction.

To publish a history article, add `src/content/pages/history/<slug>.md` with `article: true` and its `sources`.
The template `src/pages/history/[slug].astro` renders it at `/history/<slug>/` and the history page lists it.
No page code is needed. Use relative links (`../../places/`).

## Code: where things go

| You want to | Put it in |
|---|---|
| read a new published dataset | a schema in `src/lib/data/schemas.ts`; read it with `load(name)` |
| compute a figure | a pure function in `src/lib/figures/`, with a unit test in `tests/` |
| format a number or date | `src/lib/figures/format.ts` (reuse what is there) |
| show a figure on a page | the page's loader in `src/lib/pages/`; the page only renders what the loader returns |
| add a data source | a runner in `pipeline/datasets/`, one line in its `REGISTRY`, an entry in `pipeline/sources.yaml` |

Reusable blocks in `src/components/`: the shared charts in `charts/` (see Charts above), `CompareBars` and
`RegionalCompare` (county comparison), `LineChart` (the main home value chart only),
`CensusTable`, `MarketPanel` and `ClosedCounts`, `SalesMap`, `Provenance` (source, last checked, data through),
`PlaceSources` and `ListingLinks`.

## No new pages

`tests/pages-guard.test.ts` lists every file allowed under `src/pages/` and fails if a page's frontmatter grows
past 25 lines. Adding a page needs the owner's agreement; almost everything belongs in `src/content/` or
`data/manual/` instead.

## Checks

Every module in `src/lib/figures` and `src/lib/site` has its own test in `tests/`. CI runs the unit tests with
`npm run coverage`, which fails if `src/lib` coverage drops below the floors in `vitest.config.ts`; raise them when
coverage goes up.

`npm run lint && npm run check && npm test && npm run knip`, then
`npm run build && npm run check:seo && npm run check:dist && npm run smoke && npm run a11y`, and `python3 -m pytest -q pipeline/tests`.
