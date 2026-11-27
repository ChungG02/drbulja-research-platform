import { readFileSync } from "node:fs";

const seed = JSON.parse(readFileSync(new URL("../seed/seed.json", import.meta.url), "utf8"));
const errors = [];
let checked = 0;

const normalizeRichText = (value) => {
  if (Array.isArray(value)) return value.map(normalizeRichText);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, part]) => [
      key, ["text", "alt", "caption", "html"].includes(key) ? "__TRANSLATED__" : normalizeRichText(part),
    ]));
  }
  return value;
};

const preservedDataShape = (data) => Object.fromEntries(
  Object.entries(data).map(([field, value]) => {
    if (["title", "excerpt", "resource_label"].includes(field)) return [field, "__TRANSLATED__"];
    return [field, normalizeRichText(value)];
  }),
);

// HTML is translatable prose, but its real markup and immutable attributes
// must survive exactly, including equations, footnote references and media.
function htmlTags(value, found = []) {
  if (Array.isArray(value)) {
    value.forEach((child) => htmlTags(child, found));
  } else if (value && typeof value === "object") {
    if (typeof value.html === "string") {
      found.push(value.html.match(/<\/?[\w:-]+(?:\s+[^<>]*?)?>/g) ?? []);
    }
    Object.entries(value).forEach(([key, child]) => {
      if (key !== "html") htmlTags(child, found);
    });
  }
  return found;
}

for (const [collection, records] of Object.entries(seed.content ?? {})) {
  const byId = new Map(records.map((entry) => [entry.id, entry]));
  const slugs = new Set();
  for (const entry of records) {
    const identity = `${entry.locale}:${entry.slug}`;
    if (slugs.has(identity)) errors.push(`${collection}/${identity}: slug collision`);
    slugs.add(identity);
    if (!entry.translationOf) continue;
    checked++;
    const root = byId.get(entry.translationOf);
    if (!root || root.locale !== "en") {
      errors.push(`${collection}/${entry.id}: broken English translation relation`);
      continue;
    }
    if (entry.status !== "published") errors.push(`${collection}/${entry.id}: not published`);
    if (JSON.stringify(preservedDataShape(root.data)) !== JSON.stringify(preservedDataShape(entry.data))) {
      errors.push(`${collection}/${entry.id}: immutable or Portable Text structure changed`);
    }
    if (JSON.stringify(htmlTags(root.data)) !== JSON.stringify(htmlTags(entry.data))) {
      errors.push(`${collection}/${entry.id}: HTML tags, footnote links or attributes changed`);
    }
    if (JSON.stringify(root.bylines ?? []) !== JSON.stringify(entry.bylines ?? [])) {
      errors.push(`${collection}/${entry.id}: source byline credits changed`);
    }
    const expectedTaxonomies = {};
    for (const [name, terms] of Object.entries(root.taxonomies ?? {})) {
      const source = seed.taxonomies.find((t) => t.name === name && t.locale === "en");
      const target = seed.taxonomies.find((t) => t.name === name && t.locale === entry.locale);
      expectedTaxonomies[name] = terms.map((slug) => {
        const sourceTerm = source?.terms.find((term) => term.slug === slug);
        return target?.terms.find((term) => term.translationOf === sourceTerm?.id)?.slug;
      });
    }
    if (JSON.stringify(expectedTaxonomies) !== JSON.stringify(entry.taxonomies ?? {})) {
      errors.push(`${collection}/${entry.id}: taxonomy assignment is not locale-linked`);
    }
  }
}
console.log(`Checked ${checked} translated content entries for source fidelity.`);
if (errors.length) {
  console.error(errors.join("\n"));
  process.exitCode = 1;
} else {
  console.log("PASS: Portable Text topology, immutable data, media and term relations preserved.");
}
