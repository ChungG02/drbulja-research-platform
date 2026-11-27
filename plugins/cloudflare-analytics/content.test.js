import test from "node:test";
import assert from "node:assert/strict";
import { enrichAnalyticsContent, invalidateContentTitleIndex } from "./content.js";

function resultFixture() {
  return {
    topPages: [
      { path: "/posts/cloudflare-dashboard/", pageViews: 20, visits: 10 },
      { path: "/fr/posts/tableau-cloudflare/", pageViews: 8, visits: 4 },
      { path: "/category/research/", pageViews: 6, visits: 3 },
      { path: "/pages/about/", pageViews: 5, visits: 2, previousPageViews: 3, previousVisits: 2 },
      { path: "/posts/characterisation-and-application-of-nematic-liquid-crystals-in-microwave-devices/", pageViews: 3, visits: 2 },
      { path: "/legacy/unknown/", pageViews: 2, visits: 1 },
      { path: "/fr/pages/a-propos/", pageViews: 1, visits: 1, previousPageViews: 1, previousVisits: 1 },
    ],
    vitalPages: [{ path: "/posts/cloudflare-dashboard/", samples: 10, lcpMs: 2000 }],
    selectedPath: { path: "/posts/cloudflare-dashboard/", pageViews: 20, visits: 10 },
    warnings: [],
  };
}

function contextFixture() {
  const items = {
    posts: [
      {
        id: "post-en",
        slug: "cloudflare-dashboard",
        locale: "en",
        status: "published",
        data: { title: "Operating a Cloudflare Analytics dashboard" },
      },
      {
        id: "post-fr",
        slug: "tableau-cloudflare",
        locale: "fr",
        status: "published",
        data: { title: "Piloter un tableau Cloudflare Analytics" },
      },
      {
        id: "post-liquid-crystals",
        slug: "characterisation-and-application-of-nematic-liquid-crystals-in-microwave-devices",
        locale: "en",
        status: "published",
        data: { title: "Characterisation and application of nematic liquid crystals in microwave devices" },
      },
    ],
    pages: [
      {
        id: "page-about-en",
        translationGroup: "about",
        slug: "about",
        locale: "en",
        status: "published",
        data: { title: "About" },
      },
      {
        id: "page-about-fr",
        translationGroup: "about",
        slug: "a-propos",
        locale: "fr",
        status: "published",
        data: { title: "À propos" },
      },
    ], products: [], services: [],
  };
  return {
    content: {
      list: async (collection) => ({ items: items[collection] ?? [], hasMore: false }),
      getPublicUrl: async () => {
        throw new Error("title indexing must not issue one URL query per entry");
      },
    },
    taxonomies: {
      getTerms: async (taxonomy) => taxonomy === "category"
        ? [{ slug: "research", label: "Research", locale: "en" }]
        : [],
    },
  };
}

test("analytics paths resolve to real CMS titles, locales, and taxonomy labels", async () => {
  invalidateContentTitleIndex();
  const result = resultFixture();
  await enrichAnalyticsContent(result, contextFixture(), {
    collections: ["posts", "pages", "products", "services"],
    locales: ["en", "fr"],
    defaultLocale: "en",
  });

  assert.equal(result.topPages[0].title, "Operating a Cloudflare Analytics dashboard");
  assert.equal(result.topPages[0].contentType, "Post");
  assert.equal(result.topPages[1].title, "Piloter un tableau Cloudflare Analytics");
  assert.equal(result.topPages[1].locale, "fr");
  assert.equal(result.topPages[2].title, "Research");
  assert.equal(result.topPages[3].title, "About");
  assert.equal(result.topPages[4].title, "Characterisation and application of nematic liquid crystals in microwave devices");
  assert.equal(result.topPages[5].title, "Non-CMS page");
  assert.equal(result.topPages[5].matched, false);
  assert.deepEqual(result.contentEntries.map((item) => item.title), [
    "Operating a Cloudflare Analytics dashboard",
    "Piloter un tableau Cloudflare Analytics",
    "About",
    "Characterisation and application of nematic liquid crystals in microwave devices",
    "À propos",
  ]);
  assert.equal(result.contentEntries[2].pageViews, 5);
  assert.equal(result.contentEntries[4].pageViews, 1);
  assert.equal(result.vitalPages[0].title, "Operating a Cloudflare Analytics dashboard");
  assert.equal(result.selectedPath.title, "Operating a Cloudflare Analytics dashboard");
  assert.deepEqual(result.contentMatch, { matched: 6, total: 7, rate: 6 / 7 });
  assert.match(result.warnings[0], /1 top URL/);
});

test("missing content capability leaves analytics available with an explicit warning", async () => {
  invalidateContentTitleIndex();
  const result = resultFixture();
  await enrichAnalyticsContent(result, {}, { locales: ["en"] });
  assert.equal(result.topPages[0].title, undefined);
  assert.match(result.warnings[0], /CMS read access/);
});
