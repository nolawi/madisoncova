# One-time setup

Accounts around the site: search engines and analytics. Each is set up once, with the owner's login. Day-to-day work is
in [OPERATIONS.md](OPERATIONS.md).

Search Console covers the site through the logcabinscout.com domain property; the sitemap is `sitemap-index.xml`.

## Google Search Console

Use the existing `logcabinscout.com` domain property. Open **Pages** and review the reasons reported for the Madison guide.
Re-submit `https://madisoncova.logcabinscout.com/sitemap-index.xml`, then use **URL Inspection** on the homepage, sales,
market, map, growth and ZIP pages. Request indexing where needed. The build checks that each sitemap page has its own
canonical, allowing it to be indexed, and can be reached by following links from the homepage.

## Bing Webmaster Tools and IndexNow

Import the domain property from Google Search Console in [Bing Webmaster Tools](https://www.bing.com/webmasters).
If import is unavailable, verify the site with a DNS record. Submit the Madison sitemap if it did not transfer, then
inspect and request indexing for the homepage. Compare a `site:madisoncova.logcabinscout.com` search before and afterward.

To opt in to IndexNow, generate a key such as the output of `openssl rand -hex 16` and set the `INDEXNOW_KEY`
repository Actions variable. The deploy publishes the public verification file and submits changed sitemap URLs after
the file is live. On the first keyed deploy or a manual “Deploy public site” run, it submits the full sitemap.
The action log distinguishes acceptance for processing from an unsuccessful notification. [IndexNow protocol](https://www.indexnow.org/documentation)

## Google Analytics 4

Create a GA4 web stream for the Madison site and set its measurement ID as the `PUBLIC_GA_MEASUREMENT_ID` repository
Actions variable. The tag loads only on the public site after deployment. Turn off Google Signals, select **Device-based**
reporting identity, and use the Demographic details report's **Region** or **City** dimension. In the stream's Enhanced
Measurement settings, leave outbound clicks on, disable history-based page changes and disable site search. GA4 records
the Log Cabin Scout, estate and other outbound links as `click` events. Use `link_domain` and `link_url` to filter them.

## Monthly Search Console report

Enable the Search Console API, grant a Google service account restricted access to the domain property, and configure
Google Workload Identity Federation for the private repository and its default branch. Call the reusable workflow
from that private repository so the report stays private. The workflow returns the top 25 queries and pages by clicks
for the homepage, sales and ZIP pages in the previous calendar month.

```yaml
name: Monthly Madison search report
on:
  schedule:
    - cron: '17 13 6 * *'
  workflow_dispatch:
permissions:
  contents: read
  id-token: write
jobs:
  report:
    uses: nolawi/madisoncova/.github/workflows/search-console-report.yml@main
    with:
      workload_identity_provider: ${{ vars.GOOGLE_WORKLOAD_IDENTITY_PROVIDER }}
      service_account: ${{ vars.SEARCH_CONSOLE_SERVICE_ACCOUNT }}
```

Download the `madison-search-console` artifact from the private workflow run. An empty list means Search Console returned
no reportable rows for that dimension and month.
