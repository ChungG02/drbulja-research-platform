import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  EDITORIAL_TEXT_KEYS,
  archiveHeroCopyFor,
  editorialText,
} from "../src/site/config/editorial-copy.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const locales = ["en", "fr", "de", "es", "ja", "ko", "zh"];
const translatedLocales = locales.filter((locale) => locale !== "en");
const criticalKeys = [
  "heroResearchesTitle",
  "heroResearchesDescription",
  "originalResearchKicker",
  "ourResearchLead",
  "ourResearchAccent",
  "browseAllResearch",
  "productsKicker",
  "patentsKicker",
  "knowledgeKicker",
  "workshopLibrary",
  "patentArchive",
];

for (const key of EDITORIAL_TEXT_KEYS) {
  for (const locale of locales) {
    assert.ok(
      editorialText(locale, key).trim(),
      `${key} must have non-empty ${locale} copy`,
    );
  }
}

for (const locale of translatedLocales) {
  for (const key of criticalKeys) {
    assert.notEqual(
      editorialText(locale, key),
      editorialText("en", key),
      `${key} must not silently reuse English for ${locale}`,
    );
  }
  for (const variant of [
    "researches",
    "patents",
    "products",
    "tutorials",
    "workshops",
    "solutions",
    "services",
  ]) {
    const copy = archiveHeroCopyFor(locale, variant);
    assert.ok(copy.headline.trim() && copy.description.trim());
  }
}

const guardedSources = [
  "src/site/compositions/ArchiveHeroBanner.astro",
  "src/site/compositions/HomePage.astro",
  "src/site/compositions/ResearchArchive.astro",
  "src/site/compositions/ServicesReference.astro",
].map((file) => ({
  file,
  source: readFileSync(path.join(root, file), "utf8"),
}));

const bannedLiterals = [
  "01 / ORIGINAL RESEARCH",
  "Our <em>Research</em>",
  "BROWSE ALL RESEARCH",
  "Explore research in RF, microwave technologies",
  "PATENT ARCHIVE</span><h2",
  "WORKSHOP LIBRARY</span>",
  "ENGINEERING FIELD NOTES</span>",
];

for (const { file, source } of guardedSources) {
  for (const literal of bannedLiterals) {
    assert.ok(
      !source.includes(literal),
      `${file} must use localized editorial copy instead of ${JSON.stringify(literal)}`,
    );
  }
}

console.log(
  `Editorial i18n PASS (${EDITORIAL_TEXT_KEYS.length} keys, ${locales.length} locales, 7 archive heroes)`,
);
