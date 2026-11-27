import test from "node:test";
import assert from "node:assert/strict";
import { cloudflareAnalyticsPlugin, createPlugin } from "./index.js";

const OPTIONS = {
  accountTag: "fc2f99e0baf3d7c624547003aa9bf9e7",
  hostname: "drbulja.chungg02.workers.dev",
};

test("EmDash native plugin registers a private admin dashboard", () => {
  const descriptor = cloudflareAnalyticsPlugin(OPTIONS);
  const plugin = createPlugin(OPTIONS);
  assert.equal(descriptor.format, "native");
  assert.equal(descriptor.entrypoint, "@chungg02/emdash-cloudflare-analytics");
  assert.equal(descriptor.adminEntry, "@chungg02/emdash-cloudflare-analytics/admin");
  assert.deepEqual(descriptor.capabilities, ["content:read", "taxonomies:read"]);
  assert.deepEqual(plugin.routes.analytics.methods, ["GET"]);
  assert.equal(plugin.routes.analytics.permission, "plugins:manage");
  assert.equal(plugin.admin.entry, "@chungg02/emdash-cloudflare-analytics/admin");
  assert.deepEqual(plugin.admin.pages.map((page) => page.path), ["/analytics"]);
});

test("EmDash admin route uses Worker Secret and returns only display data", async () => {
  const oldToken = process.env.CF_ANALYTICS_API_TOKEN;
  const oldFetch = globalThis.fetch;
  process.env.CF_ANALYTICS_API_TOKEN = "server-only-token-not-for-browser";
  let queries = 0;
  globalThis.fetch = async (_url, options) => {
    queries += 1;
    assert.equal(options.headers.Authorization, "Bearer server-only-token-not-for-browser");
    const { query, variables } = JSON.parse(options.body);
    assert.equal(variables.host, OPTIONS.hostname);
    let account;
    if (query.includes("query AnalyticsInsights")) {
      account = {
        previousTotals: [{ count: 12, sum: { visits: 4 } }],
        previousPages: [],
        countries: [{ count: 12, dimensions: { countryName: "Vietnam" } }],
        browsers: [], operatingSystems: [],
      };
    } else if (query.includes("query WebVitals")) {
      account = { vitals: [], vitalPages: [], vitalDevices: [] };
    } else if (query.includes("query NavigationTypes")) {
      account = { navigationTypes: [] };
    } else {
      account = {
        totals: [{ count: 17, sum: { visits: 5 } }],
        timeline: [{ count: 17, sum: { visits: 5 }, dimensions: { date: "2026-11-10" } }],
        topPages: [{ count: 12, sum: { visits: 4 }, dimensions: { requestPath: "/" } }],
        referrers: [], devices: [],
      };
    }
    return {
      ok: true,
      json: async () => ({
        data: { viewer: { accounts: [account] } },
      }),
    };
  };

  try {
    const plugin = createPlugin(OPTIONS);
    const response = await plugin.routes.analytics.handler({
      request: new Request("https://cms.test/_emdash/api/plugins/cloudflare-web-analytics/analytics?period=7"),
      content: {
        list: async () => ({ items: [], hasMore: false }),
      },
      taxonomies: {
        getTerms: async () => [],
      },
    });
    assert.equal(queries, 4);
    assert.equal(response.result.pageViews, 17);
    assert.equal(response.result.topPages[0].title, "Homepage");
    assert.equal(typeof response.durationMs, "number");
    assert.equal(response.hostname, OPTIONS.hostname);
    assert.equal(JSON.stringify(response).includes("server-only-token-not-for-browser"), false);
  } finally {
    globalThis.fetch = oldFetch;
    if (oldToken === undefined) delete process.env.CF_ANALYTICS_API_TOKEN;
    else process.env.CF_ANALYTICS_API_TOKEN = oldToken;
  }
});
