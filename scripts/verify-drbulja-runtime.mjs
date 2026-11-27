import { readFile, writeFile } from "node:fs/promises";
const seed = JSON.parse(
  await readFile(new URL("../seed/seed.json", import.meta.url), "utf8"),
);
const permalinks = JSON.parse(
  await readFile(
    new URL("../src/site/config/wordpress-permalinks.json", import.meta.url),
    "utf8",
  ),
);
const origin = process.env.DRBULJA_TEST_URL || "http://localhost:4321";
const cases = [
  ["/", 200],
  ["/posts", 200],
  ["/products", 200],
  ["/services", 200],
  ["/does-not-exist-drbulja-test/", 404],
  ["/posts/does-not-exist-drbulja-test", 404],
  ["/products/does-not-exist-drbulja-test", 404],
  ["/services/does-not-exist-drbulja-test", 404],
  ["/pages/does-not-exist-drbulja-test", 404],
  ["/category/does-not-exist-drbulja-test", 404],
  ["/search?q=filter", 200],
  ["/rss.xml", 200],
  ["/robots.txt", 200],
  ["/sitemap.xml", 200],
];
for (const [collection, entries] of Object.entries(seed.content))
  for (const e of entries)
    if (e.status === "published") {
      const canonical =
        permalinks[collection]?.[e.slug] ??
        (collection === "services" && e.slug === "services"
          ? "/services/"
          : `/${collection}/${e.slug}`);
      cases.push([canonical, 200]);
      if (
        permalinks[collection]?.[e.slug] &&
        canonical !== `/${collection}/${e.slug}/`
      ) {
        cases.push([`/${collection}/${e.slug}/`, 301, canonical]);
      }
    }
for (const tax of seed.taxonomies)
  for (const term of tax.terms) cases.push([`/${tax.name}/${term.slug}`, 200]);
const results = [];
let index = 0;
try {
  const preflight = await fetch(origin, { signal: AbortSignal.timeout(15000) });
  if (preflight.status !== 200)
    throw new Error(`Home returned ${preflight.status}`);
} catch (error) {
  console.error("Runtime target unavailable:", String(error));
  process.exit(1);
}

async function worker() {
  while (index < cases.length) {
    const [path, expected] = cases[index++];
    try {
      const r = await fetch(new URL(path, origin), {
        signal: AbortSignal.timeout(15000),
        redirect: "manual",
      });
      const html = await r.text();
      const redirectTarget = cases.find((c) => c[0] === path && c[2])?.[2];
      const actualRedirect = r.headers.get("location");
      const locationMatches =
        !redirectTarget ||
        (actualRedirect && new URL(actualRedirect, origin).pathname === redirectTarget);
      const ok = r.status === expected && locationMatches;
      results.push({ path, expected, status: r.status, ok });
      if (path === "/") {
        for (const [kind, expected] of [
          ["publication", 4],
          ["project", 3],
          ["news", 3],
        ]) {
          const actual = (
            html.match(new RegExp(`data-home-feature="${kind}"`, "g")) ?? []
          ).length;
          if (actual !== expected)
            results.push({ path: "/", kind, expected, actual, ok: false });
        }
        for (const marker of [
          'class="academic-footer"',
          "data-academic-contact",
          'id="contact-home"',
        ])
          if (!html.includes(marker))
            results.push({ path: "/", missing: marker, ok: false });
        const expectedLinks = new Set([
          ...Object.values(permalinks.posts),
          ...Object.values(permalinks.products),
        ]);
        const detailLinks = [...html.matchAll(/href="(\/[^"?#]+)"/g)]
          .map((match) => match[1])
          .filter((href) => expectedLinks.has(href));
        const unique = [...new Set(detailLinks)];
        if (unique.length !== 10)
          results.push({
            path: "/",
            expectedDistinctFeaturedEntries: 10,
            actual: unique.length,
            ok: false,
          });
      }
      if (
        path === permalinks.posts["how-to-design-and-tune-an-rf-filter"] &&
        (!html.includes("<math") || !html.includes("<mtable"))
      )
        results.push({ path, missing: "MathML matrix", ok: false });
      if (path === "/sitemap.xml" && r.status === 200) {
        const sample = permalinks.posts[
          "characterisation-and-application-of-nematic-liquid-crystals-in-microwave-devices"
        ];
        if (!html.includes(sample))
          results.push({ path, missing: "WordPress canonical permalink", ok: false });
      }
    } catch (error) {
      results.push({ path, ok: false, error: String(error) });
    }
  }
}
await Promise.all(Array.from({ length: 4 }, worker));
const report = {
  origin,
  total: results.length,
  passed: results.filter((r) => r.ok).length,
  failed: results.filter((r) => !r.ok),
  results,
};
await writeFile(
  "drbulja-runtime-results.json",
  JSON.stringify(report, null, 2),
);
console.log(
  JSON.stringify(
    { total: report.total, passed: report.passed, failed: report.failed },
    null,
    2,
  ),
);
if (report.failed.length) process.exitCode = 1;
