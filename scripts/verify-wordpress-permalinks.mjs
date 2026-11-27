import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const base = new URL("../", import.meta.url);
const seed = JSON.parse(await readFile(new URL("seed/seed.json", base), "utf8"));
const mappings = JSON.parse(
  await readFile(
    new URL("src/site/config/wordpress-permalinks.json", base),
    "utf8",
  ),
);

const seenPaths = new Map();
const counts = {};
for (const collection of ["pages", "posts", "products", "services"]) {
  const entries = seed.content[collection] ?? [];
  const keyed = new Map(entries.map((entry) => [entry.slug, entry]));
  const mapping = mappings[collection];
  assert.ok(mapping && typeof mapping === "object", `Missing ${collection}`);
  for (const [slug, path] of Object.entries(mapping)) {
    const entry = keyed.get(slug);
    assert.ok(entry, `Unknown ${collection}/${slug}`);
    assert.match(entry.id, /^wp-\d+$/, `Not an imported WordPress entry: ${entry.id}`);
    assert.ok(path.startsWith("/") && path.endsWith("/"), path);
    assert.ok(!path.includes("?"), path);
    assert.ok(!seenPaths.has(path), `Path conflict: ${path}`);
    seenPaths.set(path, `${collection}/${slug}`);
  }
  const importedCount = entries.filter((entry) => /^wp-\d+$/.test(entry.id)).length;
  assert.equal(Object.keys(mapping).length, importedCount, `${collection} coverage`);
  counts[collection] = importedCount;
}

const sample =
  "/characterisation-and-application-of-nematic-liquid-crystals-in-microwave-devices-1643/";
assert.equal(
  mappings.posts[
    "characterisation-and-application-of-nematic-liquid-crystals-in-microwave-devices"
  ],
  sample,
);
assert.equal(mappings.pages["terms-conditions"], "/terms-conditions/");
assert.equal(mappings.services["monopole-antenna-design"], "/services/monopole-antenna-design/");

// CMS redirects for WordPress-imported content would conflict with the
// internal SSR rewrite. The routing layer owns those redirects instead.
for (const record of seed.redirects ?? []) {
  assert.ok(!seenPaths.has(record.source), `Obsolete WordPress redirect: ${record.source}`);
  assert.ok(
    !/^\/(posts|products|pages)\//.test(record.source),
    `Potential internal rewrite loop: ${record.source}`,
  );
}

console.log(
  JSON.stringify(
    { result: "PASS", mappedContent: seenPaths.size, byCollection: counts, cmsRedirects: seed.redirects.length },
    null,
    2,
  ),
);
