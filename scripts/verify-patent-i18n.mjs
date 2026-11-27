import { readFileSync } from "node:fs";

import { parsePatentMetadata } from "../src/site/config/patent-metadata.ts";

const seed = JSON.parse(
  readFileSync(new URL("../seed/seed.json", import.meta.url), "utf8"),
);
const locales = ["en", "fr", "de", "es", "ja", "ko", "zh"];
const errors = [];

const categoryByLocale = new Map(
  seed.taxonomies
    .filter((taxonomy) => taxonomy.name === "category")
    .map((taxonomy) => [taxonomy.locale, taxonomy]),
);
const englishPatentTerm = categoryByLocale
  .get("en")
  ?.terms.find((term) => term.slug === "patents");

if (!englishPatentTerm) {
  throw new Error("English patents category is missing from seed.json");
}

const localizedPatentSlug = (locale) => {
  const term = categoryByLocale
    .get(locale)
    ?.terms.find(
      (candidate) =>
        candidate.id === englishPatentTerm.id ||
        candidate.translationOf === englishPatentTerm.id,
    );
  if (!term) errors.push(`${locale}: localized patents category is missing`);
  return term?.slug;
};

const patentPosts = (locale) => {
  const slug = localizedPatentSlug(locale);
  return seed.content.posts.filter(
    (post) =>
      post.locale === locale && post.taxonomies?.category?.includes(slug),
  );
};

const englishPosts = patentPosts("en");
const englishById = new Map(englishPosts.map((post) => [post.id, post]));
const yearHistogram = (posts, locale) =>
  posts.reduce((histogram, post) => {
    const metadata = parsePatentMetadata(post.data, locale);
    const year = metadata.filedYear ?? "missing";
    histogram.set(year, (histogram.get(year) ?? 0) + 1);
    return histogram;
  }, new Map());
const signature = (histogram) =>
  [...histogram.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([year, count]) => `${year}:${count}`)
    .join(",");

const englishYears = yearHistogram(englishPosts, "en");

for (const locale of locales) {
  const posts = patentPosts(locale);
  const years = yearHistogram(posts, locale);
  console.log(
    `${locale}: ${posts.length} patent records; years ${signature(years)}`,
  );

  if (posts.length !== englishPosts.length) {
    errors.push(
      `${locale}: expected ${englishPosts.length} patent records, found ${posts.length}`,
    );
  }
  if (signature(years) !== signature(englishYears)) {
    errors.push(`${locale}: filed-year distribution differs from English`);
  }

  for (const post of posts) {
    const source =
      locale === "en" ? post : englishById.get(post.translationOf);
    if (!source) {
      errors.push(`${locale}/${post.id}: English translation source is missing`);
      continue;
    }
    const expected = parsePatentMetadata(source.data, "en");
    const actual = parsePatentMetadata(post.data, locale);
    for (const field of [
      "filedYear",
      "recordType",
      "publicationNumber",
      "patentNumber",
    ]) {
      if ((actual[field] ?? null) !== (expected[field] ?? null)) {
        errors.push(
          `${locale}/${post.id}: ${field} ${JSON.stringify(actual[field])} != English ${JSON.stringify(expected[field])}`,
        );
      }
    }
  }
}

if (errors.length > 0) {
  console.error(`\nFAIL: ${errors.length} patent localization checks failed.`);
  console.error(errors.join("\n"));
  process.exitCode = 1;
} else {
  console.log(
    "\nPASS: patent filed years, types and record numbers match English across all seven locales.",
  );
}
