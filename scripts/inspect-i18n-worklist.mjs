import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Read-only field-level translation inventory for the active EN -> 6 locale
 * backlog. Does not invent target text, update seed or publish anything.
 * --jsonl emits one source-faithful work item per missing localized record.
 */
const args = process.argv.slice(2);
const seedPath = resolve(args.find((arg) => !arg.startsWith("--")) ?? "seed/seed.json");
const seed = JSON.parse(readFileSync(seedPath, "utf8"));
const targets = ["fr", "de", "es", "ja", "ko", "zh"];
const jobs = [];
const totals = {};

function collectVisibleFields(data) {
  const segments = [];
  const push = (path, kind, value) => {
    if (typeof value === "string" && value.trim()) {
      segments.push({ path, kind, source: value });
    }
  };
  for (const field of ["title", "excerpt", "resource_label"]) {
    push("data." + field, field, data?.[field]);
  }
  const visit = (value, path) => {
    if (Array.isArray(value)) {
      value.forEach((item, index) => visit(item, path + "[" + index + "]"));
      return;
    }
    if (!value || typeof value !== "object") return;
    if (value._type === "span") push(path + ".text", "span", value.text);
    if (value._type === "htmlBlock") push(path + ".html", "html-preserve-markup", value.html);
    // Both CMS media alt and Portable Text image descriptions need translation.
    push(path + ".alt", "image-alt", value.alt);
    push(path + ".caption", "image-caption", value.caption);
    for (const [key, child] of Object.entries(value)) {
      if (["text", "html", "alt", "caption", "_key", "marks", "markDefs", "href", "filename", "url", "publication_date", "resource_url"].includes(key)) continue;
      visit(child, path + "." + key);
    }
  };
  for (const [key, value] of Object.entries(data ?? {})) {
    if (["title", "excerpt", "resource_label", "publication_date", "resource_url"].includes(key)) continue;
    visit(value, "data." + key);
  }
  return segments;
}

for (const [collection, records] of Object.entries(seed.content ?? {})) {
  const source = records.filter((item) => item.locale === "en");
  totals[collection] = { english: source.length, pending: 0, segments: 0, textCharacters: 0, htmlSegments: 0 };
  for (const root of source) {
    const segments = collectVisibleFields(root.data);
    for (const locale of targets) {
      const siblings = records.filter((item) => item.locale === locale && item.translationOf === root.id);
      if (siblings.length > 1) throw new Error("Duplicate translation root for " + collection + "/" + root.id + "/" + locale);
      if (siblings.length === 1) continue;
      const task = {
        collection, sourceId: root.id, sourceSlug: root.slug,
        locale, fields: segments,
        sourceTaxonomies: root.taxonomies ?? {},
      };
      jobs.push(task);
      totals[collection].pending++;
      totals[collection].segments += segments.length;
      totals[collection].htmlSegments += segments.filter((part) => part.kind === "html-preserve-markup").length;
      totals[collection].textCharacters += segments.reduce((sum, part) => sum + part.source.length, 0);
    }
  }
}

if (args.includes("--jsonl")) {
  jobs.forEach((job) => process.stdout.write(JSON.stringify(job) + "\n"));
} else {
  console.log("Read-only EN-first i18n backlog (six target locales):");
  for (const [name, summary] of Object.entries(totals)) {
    console.log(name.padEnd(10), JSON.stringify(summary));
  }
  console.log("TOTAL", jobs.length, "missing true locale siblings. No translated text was synthesized.");
  console.log("This inventory includes HTML blocks as atomic translation tasks; preserve tags, attributes, anchors, formula markup, links and media URLs.");
}
