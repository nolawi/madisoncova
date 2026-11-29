# Managing content

The site is a hub, not a pile of pages. Content is data: edit a file under `src/content/` or
`data/manual/`, run the checks, open a pull request. Do not add new files under `src/pages/`.

## Sections (`src/content/sections.yaml`)

One entry per section. It drives the top menu, breadcrumbs, the homepage hub, the footer,
the sharing image, the "Official sources" list and the pages the smoke and accessibility checks
visit. The file is validated at build time (`src/lib/sections.ts`): an unknown source key, a bad
path or a menu entry that is not a section fails the build.

- Rename a section: change `name`, `nav` or `crumb`.
- Add an official source: add it under `sources` (https only), then list its key in the section's `official`.
- Change a sharing image: edit `image`, then run `npm run og` and commit `public/og/`.

## Places and growth cases (`data/manual/places/*.yaml`)

See `docs/PLACES.md`. Run `python3 -m pipeline.places` after editing.

Pages read these records through the `places` content collection (`src/content.config.ts`), which checks
every field against a schema at build time. A wrong status, a non-https source or a missing summary fails
`npm run check` and the build, with the record id and field in the error. Pages call `getPlaces()` from
`src/lib/collections.ts`; they never read the JSON directly.

## Written pages (`src/content/pages/`)

Every page's words live in Markdown: frontmatter holds `title` (20 to 110 characters), `description`
(70 to 160), `heading`, `summary` (the card text on its section page), `order` and `related` links;
the body is the page's introduction. Data-backed pages keep their charts and tables in `.astro` and
read their words from here.

To publish a new history article, add `src/content/pages/history/<slug>.md` with `article: true`
and its `sources`. The template `src/pages/history/[slug].astro` renders it at `/history/<slug>/`
and the history page lists it automatically. No page code is needed. Use relative links
(`../../places/`) so the site works under any base path.

## Building blocks (`src/components/`)

Reuse these instead of writing new markup:

| Component | Use |
|---|---|
| `CompareBars` | Madison vs nearby counties, bar panels by period |
| `RegionalCompare` | the comparison with summary, table and Page County note |
| `LineChart` | a value over time |
| `CensusTable` | Census estimates with margins of error |
| `MarketPanel`, `ClosedCounts` | home value and sales panels |
| `SalesMap` | sales on a map; `src/scripts/places-map.ts` for places |
| `Provenance` | "source, last checked, data through" note under a figure |
| `PlaceSources` | a record's source list |
| `ListingLinks` | links out to listing sites |

The layout (`Base.astro`) adds the menu, breadcrumbs, structured data, sharing image, Official
sources and Related pages, all from `sections.yaml`.

## No new pages

`tests/pages-guard.test.ts` lists every file allowed under `src/pages/`. Adding one fails the tests.
Changing that list needs the owner's agreement; almost everything belongs in `src/content/` or
`data/manual/` instead.

## Checks

`npm run lint && npm run check && npm test`, then `npm run build && npm run check:seo && npm run smoke && npm run a11y`.
