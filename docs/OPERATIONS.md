# Operations

Everything lives in the public repository https://github.com/nolawi/madisoncova: source, CI, the weekly refresh and
GitHub Pages. Never commit secrets, raw source files or owner names.

## Workflows

| Workflow | When | What |
|---|---|---|
| `CI` (`python-tests`, `web-checks`, `build`) | every PR and push to `main` | pytest (fails if `data/published` would differ); lint, types, unit tests, knip; build, SEO, smoke and accessibility checks. Uploads a `site-preview` artifact. |
| `Deploy public site` | push to `main` | builds and force-pushes `dist/` to `gh-pages` |
| `Data refresh` | Mondays 11:17 UTC, or "Run workflow" | runs the pipeline; if data changed, opens or updates one PR from `refresh/auto` with auto-merge |
| `Dependabot` | monthly | grouped npm and GitHub Actions updates |

Python dependencies are updated by hand: bump `requirements.txt`, install into a fresh venv,
`pip freeze > requirements.lock`, run the Python tests.

## Data pipeline

`pipeline/sources.yaml` lists every source. `python3 -m pipeline.refresh` runs the runner registered for each one in
`pipeline/datasets/__init__.py`. A runner skips unchanged payloads, parses, validates and writes
`data/published/<dataset>.json` with its provenance. A failed source keeps its last good snapshot and shows as stale.

**Add a source:** an entry in `pipeline/sources.yaml`, a runner `pipeline/datasets/<name>.py` with `run(ctx)`, one line
in `REGISTRY`, a schema in `src/lib/data/schemas.ts`, and a test in `pipeline/tests/`.

**County sales** have no feed. Re-import a new file on a branch with
`python3 -m pipeline.refresh --manual county_verified_sales=<file>`. The first refresh of each month also runs
`pipeline/sales_watch.py`, which looks for a newer county sales file, switches to it if it parses (that PR is not
auto-merged), and otherwise opens a "Sales watch" issue.

**Rebuilt by hand**, only after a new Census or TIGER year (download URLs are in the files named):

| Data | Command |
|---|---|
| map context layers | `python3 -m pipeline.context_layers --tiger-dir <dir> --gnis <DomesticNames_VA.txt>` |
| ZIP 22727 and town outlines (`data/manual/areas.yaml`) | `python3 -m pipeline.areas --zcta <zcta zip> --place <place zip>` |
| drive times to town (`pipeline/drive_times.py`) | `python3 -m pipeline.drive_times --roads <roads zip>` |

## Public site

https://madisoncova.logcabinscout.com/ is served by GitHub Pages from the `gh-pages` branch (DNS: `CNAME madisoncova →
nolawi.github.io` at GoDaddy). `.github/workflows/deploy.yml` builds with the public URL and pushes `dist/` there.
Keep `public/CNAME` in the repo, or Pages drops the custom domain on the next deploy.

Search Console covers the site through the logcabinscout.com domain property; the sitemap is `sitemap-index.xml`.
