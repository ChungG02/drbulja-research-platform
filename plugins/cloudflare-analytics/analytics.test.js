import test from "node:test";
import assert from "node:assert/strict";
import {
  DASHBOARD_QUERY,
  INSIGHTS_QUERY,
  NAVIGATION_QUERY,
  WEB_VITALS_QUERY,
  groupAcquisitionChannels,
  loadAnalytics,
  normalizePath,
  resolveDateRange,
  resolvePreviousRange,
} from "./analytics.js";

const NOW = new Date("2026-11-10T08:00:00.000Z");
const SETTINGS = {
  token: "test-token-never-render",
  accountTag: "fc2f99e0baf3d7c624547003aa9bf9e7",
  hostname: "drbulja.chungg02.workers.dev",
  range: { from: "2026-11-04", to: "2026-11-10" },
};

function response(account) {
  return {
    ok: true,
    json: async () => ({ data: { viewer: { accounts: [account] } } }),
  };
}

function coreAccount() {
  return {
    totals: [{ count: 24, sum: { visits: 9 } }],
    timeline: [
      { count: 20, sum: { visits: 7 }, dimensions: { date: "2026-11-10" } },
      { count: 4, sum: { visits: 2 }, dimensions: { date: "2026-11-09" } },
    ],
    topPages: [{ count: 17, sum: { visits: 6 }, dimensions: { requestPath: "/posts/a/" } }],
    referrers: [
      { count: 11, dimensions: { refererHost: "" } },
      { count: 8, dimensions: { refererHost: "google.com" } },
    ],
    devices: [
      { count: 14, dimensions: { deviceType: "mobile" } },
      { count: 10, dimensions: { deviceType: "desktop" } },
    ],
  };
}

function successfulTransport(requests = []) {
  return async (url, options) => {
    const body = JSON.parse(options.body);
    requests.push({ url, options, body });
    if (body.query.includes("query AnalyticsInsights")) {
      return response({
        previousTotals: [{ count: 20, sum: { visits: 8 } }],
        previousPages: [{ count: 10, sum: { visits: 4 }, dimensions: { requestPath: "/posts/a/" } }],
        countries: [{ count: 18, dimensions: { countryName: "Vietnam" } }],
        browsers: [{ count: 16, dimensions: { userAgentBrowser: "Chrome" } }],
        operatingSystems: [{ count: 13, dimensions: { userAgentOS: "Android" } }],
      });
    }
    if (body.query.includes("query WebVitals")) {
      return response({
        vitals: [{
          count: 123,
          quantiles: {
            largestContentfulPaintP75: 2_100_000,
            interactionToNextPaintP75: 180_000,
            cumulativeLayoutShiftP75: 0.08,
            firstContentfulPaintP75: 1_200_000,
            timeToFirstByteP75: 640_000,
          },
        }],
        vitalPages: [{
          count: 80,
          dimensions: { requestPath: "/posts/a/" },
          quantiles: {
            largestContentfulPaintP75: 2_400_000,
            interactionToNextPaintP75: 190_000,
            cumulativeLayoutShiftP75: 0.09,
            firstContentfulPaintP75: 1_300_000,
            timeToFirstByteP75: 680_000,
          },
        }],
        vitalDevices: [{
          count: 70,
          dimensions: { deviceType: "mobile" },
          quantiles: {
            largestContentfulPaintP75: 2_600_000,
            interactionToNextPaintP75: 210_000,
            cumulativeLayoutShiftP75: 0.1,
            firstContentfulPaintP75: 1_400_000,
            timeToFirstByteP75: 700_000,
          },
        }],
      });
    }
    if (body.query.includes("query NavigationTypes")) {
      return response({
        navigationTypes: [{ count: 12, dimensions: { navigationType: "navigate" } }],
      });
    }
    if (body.query.includes("query ExactPage")) {
      return response({ page: [{ count: 2, sum: { visits: 1 } }] });
    }
    return response(coreAccount());
  };
}

test("preset, custom, and previous ranges validate calendar days and 90-day limit", () => {
  const range = resolveDateRange({ period: "7" }, NOW);
  assert.deepEqual(range, { period: "7", from: "2026-11-04", to: "2026-11-10" });
  assert.deepEqual(resolvePreviousRange(range), { from: "2026-10-28", to: "2026-11-03" });
  assert.deepEqual(resolveDateRange({ period: "custom", from: "2026-10-01", to: "2026-10-31" }, NOW), {
    period: "custom", from: "2026-10-01", to: "2026-10-31",
  });
  assert.throws(() => resolveDateRange({ period: "custom", from: "2026-02-01", to: "2026-11-10" }, NOW), /90 days/);
  assert.throws(() => resolveDateRange({ period: "custom", from: "2026-11-31", to: "2026-11-10" }, NOW), /Invalid calendar date/);
  assert.throws(() => resolveDateRange({ period: "custom", from: "2026-11-11", to: "2026-11-11" }, NOW), /Future dates/);
});

test("path accepts a local URL and blocks external domains", () => {
  assert.equal(normalizePath("/posts/a/?from=nav#main", SETTINGS.hostname), "/posts/a/");
  assert.equal(normalizePath("https://drbulja.chungg02.workers.dev/posts/a", SETTINGS.hostname), "/posts/a");
  assert.equal(normalizePath("", SETTINGS.hostname), "");
  assert.throws(() => normalizePath("https://example.com/posts/a", SETTINGS.hostname), /must belong to/);
});

test("queries real traffic, audience, acquisition, comparison, and page-level Web Vitals", async () => {
  const requests = [];
  const result = await loadAnalytics({ ...SETTINGS, transport: successfulTransport(requests) });

  assert.equal(requests.length, 4);
  assert.ok(requests.every((request) => request.url.includes("api.cloudflare.com")));
  assert.ok(requests.every((request) => request.options.headers.Authorization === "Bearer test-token-never-render"));
  assert.equal(requests[0].body.variables.host, SETTINGS.hostname);
  assert.equal(requests[0].body.variables.start, "2026-11-04");
  assert.match(DASHBOARD_QUERY, /rumPageloadEventsAdaptiveGroups/);
  assert.match(DASHBOARD_QUERY, /topPages:[\s\S]*limit: 500/);
  assert.match(INSIGHTS_QUERY, /previousPages:[\s\S]*limit: 500/);
  assert.match(INSIGHTS_QUERY, /userAgentBrowser/);
  assert.match(WEB_VITALS_QUERY, /rumWebVitalsEventsAdaptiveGroups/);
  assert.match(NAVIGATION_QUERY, /navigationType/);
  assert.deepEqual([result.visits, result.pageViews], [9, 24]);
  assert.deepEqual(result.previous, { visits: 8, pageViews: 20 });
  assert.equal(result.webVitals.lcpMs, 2100);
  assert.equal(result.webVitals.cls, 0.08);
  assert.equal(result.countries[0].name, "Vietnam");
  assert.equal(result.navigationTypes[0].name, "navigate");
  assert.equal(result.vitalPages[0].path, "/posts/a/");
  assert.equal(result.vitalsByDevice[0].name, "mobile");
  assert.equal(result.topPages[0].changePct, 0.7);
  assert.deepEqual(result.timeline.map((item) => item.date), ["2026-11-09", "2026-11-10"]);
  assert.equal(result.referrers[0].name, "Direct / Unknown");

  assert.equal(JSON.stringify(result).includes(SETTINGS.token), false);
});

test("an empty previous period is treated as zero traffic instead of missing comparison data", async () => {
  const fallback = successfulTransport();
  const transport = async (url, options) => {
    const { query } = JSON.parse(options.body);
    if (query.includes("query AnalyticsInsights")) {
      return response({
        previousTotals: [],
        previousPages: [],
        countries: [],
        browsers: [],
        operatingSystems: [],
      });
    }
    return fallback(url, options);
  };

  const result = await loadAnalytics({ ...SETTINGS, transport });
  assert.deepEqual(result.previous, { visits: 0, pageViews: 0 });
  assert.equal(result.topPages[0].isNew, true);
});

test("referrers are grouped into useful acquisition channels without inventing counts", () => {
  const channels = groupAcquisitionChannels([
    { name: "Direct / Unknown", count: 10 },
    { name: "google.com", count: 8 },
    { name: "linkedin.com", count: 4 },
    { name: "example.org", count: 2 },
  ]);
  assert.deepEqual(channels, [
    { name: "Direct", count: 10 },
    { name: "Organic Search", count: 8 },
    { name: "Social", count: 4 },
    { name: "Referral", count: 2 },
  ]);
});

test("exact URL query remains separate from aggregate and optional queries", async () => {
  const requests = [];
  const result = await loadAnalytics({
    ...SETTINGS,
    path: "/posts/a/",
    transport: successfulTransport(requests),
  });
  const exact = requests.find((request) => request.body.query.includes("query ExactPage"));
  assert.equal(requests.length, 5);
  assert.equal(exact.body.variables.path, "/posts/a/");
  assert.deepEqual(result.selectedPath, { path: "/posts/a/", pageViews: 2, visits: 1 });
});

test("optional analytics degrade with a visible warning while core traffic remains", async () => {
  const transport = async (_url, options) => {
    const { query } = JSON.parse(options.body);
    if (query.includes("query WebAnalytics")) return response(coreAccount());
    return {
      ok: true,
      json: async () => ({ errors: [{ message: "dataset is not available on this account" }] }),
    };
  };
  const result = await loadAnalytics({ ...SETTINGS, transport });
  assert.equal(result.pageViews, 24);
  assert.equal(result.warnings.length, 3);
});

test("errors and missing credentials fail closed, never invent successful statistics", async () => {
  await assert.rejects(() => loadAnalytics({ ...SETTINGS, token: "" }), /Worker Secret/);
  await assert.rejects(() => loadAnalytics({
    ...SETTINGS,
    transport: async () => ({ ok: false, status: 403 }),
  }), /403/);
  await assert.rejects(() => loadAnalytics({
    ...SETTINGS,
    transport: async () => ({
      ok: true,
      json: async () => ({ errors: [{ message: "field not found" }] }),
    }),
  }), /field not found/);
});
