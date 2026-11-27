# Cloudflare Web Analytics in EmDash Admin — Page Intelligence 10.0

## Included capabilities

- A local native plugin under `plugins/cloudflare-analytics/` that runs with EmDash without modifying the core Admin UI.
- A native React/Kumo Admin page with a responsive SVG chart, light/dark color support, a compact operations header, and a data-first layout.
- The **Website Analytics** page at `/_emdash/admin/plugins/cloudflare-web-analytics/analytics`.
- A private `GET` route protected by the EmDash `plugins:manage` permission.
- Cloudflare GraphQL queries scoped by **Account ID and hostname** to prevent traffic from other properties from being mixed in.
- Five reports: **Overview**, **Content**, **Acquisition**, **Audience**, and **Performance**.
- Page Views, Visits, Pages per Visit, and Mobile Share KPIs with compact inline trend indicators. Growth and decline appear beside the value; an empty previous period is shown as new traffic rather than missing comparison data. KPI cards stay visually clean without decorative sparklines.
- The Overview combines multiple chart forms using real RUM data: a daily area/line trend, acquisition donut, stacked device composition, ranked page-path bars, and country distribution bars.
- Acquisition uses a channel donut, a referrer treemap, and stacked navigation-type composition. Audience uses geographic ranking bars, a device donut, browser columns, and operating-system composition so every visualization matches the structure of its source data.
- Up to 500 traffic URLs with previous-period movement and session depth, so lower-volume article pages are not hidden behind taxonomy archives.
- The Content report follows the familiar analytics page-path model and ranks the 10 busiest URLs, including homepage, archives, taxonomies, and individual content.
- Each localized URL remains a separate row because this report measures paths rather than CMS translation identities.
- The page-path table displays Visits, Page Views, and previous-period movement. Resolved CMS titles remain available as link tooltips.
- A single cached content index by collection, locale, and slug. It never calls `getPublicUrl()` once per entry, avoiding N+1 database work and Worker timeouts.
- Direct, Organic Search, Social, and Referral channel grouping while preserving detailed referrer hosts.
- Country, browser, operating system, device, and navigation-type breakdowns from real Cloudflare dimensions.
- Core Web Vitals p75 for LCP, INP, CLS, FCP, and TTFB, including page and device breakdowns.
- Operational signals for traffic change, top-five concentration, organic opportunity, mobile performance, and unmatched CMS URLs.
- UTC filters for 7, 30, or 90 days and a custom range of up to 90 days.
- Explicit partial-data warnings when optional Cloudflare datasets are unavailable. The dashboard does not fabricate bounce rate, conversions, or engagement time.

## Before running

1. Production must provide `CF_ANALYTICS_API_TOKEN` as a Cloudflare Worker Secret.
2. `astro.config.mjs` contains the Account ID and hostname for this property. Update them when moving the plugin to another project.
3. Install the lockfile dependencies with `pnpm install --frozen-lockfile`.
4. Run:

   ```powershell
   node plugins/cloudflare-analytics/analytics.test.js
   node plugins/cloudflare-analytics/content.test.js
   node plugins/cloudflare-analytics/integration.test.js
   pnpm typecheck
   pnpm build
   ```

5. Sign in with an Admin account that has `plugins:manage`, then open **Website Analytics** from the Plugins navigation.

For local development, create `.dev.vars` next to `wrangler.jsonc` with `CF_ANALYTICS_API_TOKEN="..."`. Never commit that file; `.gitignore` should exclude `.dev.vars*`.

## Production validation

1. Load the seven-day report and compare Visits and Page Views with the immediately preceding seven-day period.
2. Compare the values against Cloudflare Web Analytics for `drbulja.chungg02.workers.dev` using the same UTC range.
3. Enter a published content URL in **Analyze URL** and select **Apply filters**.
4. Confirm that the top page paths, Visits, and Page Views match Cloudflare for the same UTC period.
5. Compare country, browser, operating system, and Core Web Vitals p75 values against Cloudflare.
6. Test the 30-day, 90-day, and custom ranges.
7. Confirm that users without `plugins:manage` cannot access the route.
8. Confirm that the Cloudflare API token never appears in response JSON, HTML, or logs.

## Implementation notes

- The token is read from `process.env.CF_ANALYTICS_API_TOKEN` only inside the native plugin runtime with Workers `nodejs_compat`.
- `/_emdash/api/plugins/cloudflare-web-analytics/analytics` is private and requires `plugins:manage`.
- The plugin declares `content:read` and `taxonomies:read`; the React client never accesses D1 or the Cloudflare token directly.
- The content-title index is cached for five minutes and invalidated after content save or delete events.
- The backend reports request duration. The client aborts after 30 seconds and displays HTTP status plus CF-Ray when an infrastructure response fails.
- Top referrers query up to 250 groups. Current and previous Top Pages queries each request up to 500 URLs for entry-level content reporting and change calculations.
- Web Vitals use p75. Cloudflare microsecond durations are converted to milliseconds or seconds in the presentation layer; CLS remains unitless.
- The plugin does not change canonical WordPress URLs, D1, R2, the seed, or multilingual content.

No production token is stored in this repository. A live-data check requires a deployed build with the Worker Secret configured.
