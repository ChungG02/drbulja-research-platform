import { readFileSync } from "node:fs";

const seedPath = new URL("../seed/seed.json", import.meta.url);
const seed = JSON.parse(readFileSync(seedPath, "utf8"));
const locales = ["en", "fr", "de", "es", "ja", "ko", "zh"];
const collections = Object.keys(seed.content ?? {});
const errors = [];

const localeOf = (item) => item.locale ?? seed.defaultLocale ?? "en";

function checkCollection(name, records) {
  const source = records.filter((record) => localeOf(record) === "en");
  const byId = new Map(records.map((record) => [record.id, record]));
  for (const locale of locales) {
    const matches = records.filter((record) => localeOf(record) === locale);
    const published = matches.filter((record) => record.status === "published");
    console.log(`${name.padEnd(12)} ${locale}: ${published.length}/${source.length} published (${matches.length} total)`);
    if (matches.length !== source.length) errors.push(`${name}/${locale}: expected ${source.length}, got ${matches.length}`);
    if (published.length !== source.length) errors.push(`${name}/${locale}: missing published translations`);
    const slugs = new Set();
    const anchors = new Set();
    for (const item of matches) {
      if (slugs.has(item.slug)) errors.push(`${name}/${locale}: duplicate slug ${item.slug}`);
      slugs.add(item.slug);
      if (locale === "en") continue;
      const anchor = byId.get(item.translationOf);
      if (!anchor || localeOf(anchor) !== "en") errors.push(`${name}/${locale}/${item.id}: invalid English translationOf`);
      if (anchors.has(item.translationOf)) errors.push(`${name}/${locale}: repeated translationOf ${item.translationOf}`);
      anchors.add(item.translationOf);
      if (!/^[a-z\d]+(?:-[a-z\d]+)*$/.test(item.slug ?? "")) errors.push(`${name}/${locale}/${item.id}: invalid ASCII slug`);
      if (anchor && item.data?.title === anchor.data?.title && (item.data?.excerpt ?? "") === (anchor.data?.excerpt ?? "")) {
        errors.push(`${name}/${locale}/${item.id}: English title and excerpt copied without translation`);
      }
    }
  }
}

if (seed.defaultLocale !== "en") errors.push("defaultLocale must remain en");
for (const collection of collections) checkCollection(collection, seed.content[collection]);

for (const tax of new Set((seed.taxonomies ?? []).map((row) => row.name))) {
  const group = seed.taxonomies.filter((row) => row.name === tax);
  const source = group.find((row) => localeOf(row) === "en");
  for (const locale of locales) {
    const rows = group.filter((row) => localeOf(row) === locale);
    console.log(`taxonomy/${tax} ${locale}: ${rows.length} definition; ${rows[0]?.terms?.length ?? 0}/${source?.terms?.length ?? 0} terms`);
    if (rows.length !== 1) errors.push(`taxonomy/${tax}/${locale}: expected one definition`);
    if (source && rows[0]?.terms?.length !== source.terms?.length) errors.push(`taxonomy/${tax}/${locale}: missing terms`);
    if (locale !== "en" && rows[0] && !rows[0].translationOf) errors.push(`taxonomy/${tax}/${locale}: missing translationOf`);
    if (locale !== "en" && rows[0] && source) {
      if (rows[0].translationOf !== source.id) errors.push(`taxonomy/${tax}/${locale}: broken definition link`);
      if (rows[0].label !== source.label || rows[0].labelSingular !== source.labelSingular) {
        errors.push(`taxonomy/${tax}/${locale}: Admin sidebar must stay English`);
      }
      const originalById = new Map(source.terms.map((term) => [term.id, term]));
      const linked = new Set();
      const slugs = new Set();
      for (const term of rows[0].terms) {
        if (!originalById.has(term.translationOf) || linked.has(term.translationOf)) errors.push(`taxonomy/${tax}/${locale}: invalid/repeated term link ${term.slug}`);
        linked.add(term.translationOf);
        if (!/^[a-z\d]+(?:-[a-z\d]+)*$/.test(term.slug) || slugs.has(term.slug)) errors.push(`taxonomy/${tax}/${locale}: invalid/colliding slug ${term.slug}`);
        slugs.add(term.slug);
        if (term.locale !== locale) errors.push(`taxonomy/${tax}/${locale}: mismatched term locale`);
      }
    }
  }
}

for (const name of new Set((seed.menus ?? []).map((menu) => menu.name))) {
  for (const locale of locales) {
    const menu = seed.menus.filter((row) => row.name === name && localeOf(row) === locale);
    console.log(`menu/${name}  ${locale}: ${menu.length}`);
    if (menu.length !== 1 || (locale !== "en" && !menu[0]?.translationOf)) errors.push(`menu/${name}/${locale}: missing linked menu`);
    if (locale !== "en" && menu.length === 1) {
      const source = seed.menus.find((row) => row.name === name && localeOf(row) === "en");
      if (menu[0].translationOf !== source?.id) errors.push(`menu/${name}/${locale}: invalid translation group`);
      if (menu[0].items.length !== source?.items.length) errors.push(`menu/${name}/${locale}: ${source?.items.length - menu[0].items.length} source items are not yet localized`);
      const sourceItems = new Map((source?.items ?? []).map((item) => [item.id, item]));
      const linked = new Set();
      for (const item of menu[0].items) {
        const origin = sourceItems.get(item.translationOf);
        if (!origin || linked.has(item.translationOf) || item.locale !== locale) errors.push(`menu/${name}/${locale}: invalid/repeated item translation ${item.id}`);
        linked.add(item.translationOf);
        if (origin?.type === "page") {
          const sibling = seed.content.pages.find((page) => page.id === item.ref && page.locale === locale && page.translationOf === origin.ref && page.status === "published");
          if (!sibling) errors.push(`menu/${name}/${locale}: page reference ${item.ref} is not a published translated sibling`);
        }
      }
    }
  }
}

if (errors.length) {
  console.error(`\nINCOMPLETE: ${errors.length} localization checks failed.`);
  console.error(errors.slice(0, 45).join("\n"));
  process.exitCode = 1;
} else {
  console.log("\nPASS: all seven published locale groups have complete, linked seed records.");
}
