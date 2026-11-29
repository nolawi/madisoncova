# Shared place records

Every place this site describes (historic homes, churches, mills, log buildings, landmarks, wineries,
communities and land-use cases) is one record in `data/manual/places/*.yaml`. `python3 -m pipeline.places`
validates them and writes `data/published/places.json`, which the site renders. CI runs
`python3 -m pipeline.places --check` through pytest, so an edited YAML file without a rebuilt
`places.json` fails.

## Stable IDs (Log Cabin Scout compatible)

`id` is `mcva-` plus a lowercase slug, for example `mcva-hebron-lutheran-church`. Once published an ID never
changes or gets reused: Log Cabin Scout (LCS-08 shared listing model) and outside links point at it. If a
place is renamed, change `name`, not `id`.

Historic places have no page of their own (#40). Each is an entry on `/places/` (anchor `#<id without mcva->`)
and on the map, and its name links to its official record: `website` if set (for example NPS), otherwise the
Virginia DHR register page for `register.dhr_id`, otherwise its first source. Old `/places/<slug>/` URLs redirect
to the `/places/` entry (`astro.config.mjs`). Land-use cases keep their page at `/growth/<slug>/`.

## Fields

| Field | Required | Notes |
|---|---|---|
| `id` | yes | see above |
| `name` | yes | |
| `type` | yes | historic-home, farm, barn, mill, church, school, civic, district, archaeological, landmark, log-structure, community, park, winery, vineyard, brewery, development |
| `era` | no | free text ("ca. 1798", "1840s") |
| `access` | yes | public, private, restricted (archaeology), mixed (districts) |
| `location` | yes | see location rules |
| `register` | no | `dhr_id`, `vlr`, `nrhp` (dates), `nrhp_ref`, `nhl` |
| `summary` | yes | 1–3 sentences in our own words; never copied text |
| `tags`, `collections` | no | collections group records for pages (the file's `meta.collection` is added automatically) |
| `sources` | yes | each: `title`, `url` (https), `accessed` (YYYY-MM-DD), `reuse` (terms in a few words) |
| `status` | yes | verified, needs-check |
| `website`, `links` | no | official site (used as the place's official link); internal links (`label`, `href`) |
| `development` | developments only | `status`, `kind`, `case`, `acres`, `units`, `megawatts`, `applicant` (business names only), `tax_map`, `timeline` (`date`, `event`, `body`, `url`), `last_checked`, `scope` |

## Location rules

`location.precision` is one of:

- `exact`: a public place at its real point. Needs `lat`, `lon` and `source` (for example "USGS GNIS feature 1467905").
- `approximate`: a point that is near, not at, the place (a campus, a district corner). Needs `source`.
  Private places at this precision are rounded to two decimals (about 1 km) when published.
- `community`: shown at the USGS GNIS point of a named community (`community: Wolftown`). Use this for
  every private home, farm and barn.
- `withheld`: not mapped. Always used for archaeological sites, and when no reliable location exists.

The validator rejects exact points for private or restricted places, archaeological sites with any
location, unknown communities, and points outside the county.

## Adding a place

1. Find the record in a primary source (DHR register page and nomination, NPS, county records, ABC licence).
2. Add it to the right YAML file with sources and `status: verified` only after checking.
3. `python3 -m pipeline.places && python3 -m pytest -q pipeline/tests/test_places.py`
4. Record any new source and its reuse terms in `SOURCES.md`.

## Context layers

`python3 -m pipeline.context_layers --tiger-dir <dir> --gnis <DomesticNames_VA.txt>` rebuilds
`data/published/context.geojson` (county line, Shenandoah National Park, roads, streams, water,
communities) and `data/published/communities.json` from Census TIGER/Line 2024 and USGS GNIS. Both are
public domain. Rebuild when TIGER publishes a new year.
