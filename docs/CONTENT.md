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

## Checks

`npm run lint && npm run check && npm test`, then `npm run build && npm run check:seo && npm run smoke && npm run a11y`.
