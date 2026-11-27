import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

/**
 * Retain only the seed topology needed by restoreSeedMedia().
 *
 * The full multilingual seed is intentionally excluded from public route
 * chunks: parsing it in a Cloudflare Worker consumes enough heap to make later
 * EmDash dynamic imports exceed the isolate memory limit.
 */
function retainMediaShape(value) {
  if (Array.isArray(value)) {
    const retained = value.map(retainMediaShape);
    return retained.some((item) => item !== undefined)
      ? retained.map((item) => item ?? null)
      : undefined;
  }

  if (!value || typeof value !== "object") return undefined;

  if (value.$media && typeof value.$media === "object") {
    return {
      $media: {
        filename: value.$media.filename,
        ...(value.$media.alt === undefined ? {} : { alt: value.$media.alt }),
      },
    };
  }

  const retained = {};
  for (const [key, child] of Object.entries(value)) {
    const compactChild = retainMediaShape(child);
    if (compactChild !== undefined) retained[key] = compactChild;
  }

  if (Object.keys(retained).length === 0) return undefined;
  if (typeof value._key === "string") retained._key = value._key;
  if (typeof value._type === "string") retained._type = value._type;
  return retained;
}

export function createSourceMediaFallbacks(seed) {
  const defaultLocale =
    typeof seed?.defaultLocale === "string" ? seed.defaultLocale : "en";
  const sources = {};

  for (const [collection, entries] of Object.entries(seed?.content ?? {})) {
    if (!Array.isArray(entries)) continue;

    for (const entry of entries) {
      if (!entry || typeof entry !== "object" || typeof entry.slug !== "string")
        continue;

      const data = retainMediaShape(entry.data);
      if (!data) continue;

      const locale =
        typeof entry.locale === "string" ? entry.locale : defaultLocale;
      const localized = (sources[collection] ??= {});
      const slugs = (localized[locale] ??= {});

      // Match the old Array.find() behavior if legacy seed rows happen to
      // share a locale and slug.
      if (!(entry.slug in slugs)) slugs[entry.slug] = data;
    }
  }

  return { defaultLocale, sources };
}

export async function generateSourceMediaFallbacks(
  seedUrl = new URL("../seed/seed.json", import.meta.url),
  outputUrl = new URL(
    "../src/queries/_shared/source-media-fallbacks.generated.json",
    import.meta.url,
  ),
) {
  const seed = JSON.parse(await readFile(seedUrl, "utf8"));
  const fallbacks = createSourceMediaFallbacks(seed);
  await writeFile(outputUrl, `${JSON.stringify(fallbacks)}\n`, "utf8");
  return fallbacks;
}

const invokedPath = process.argv[1] ? pathToFileURL(process.argv[1]).href : null;
if (invokedPath === import.meta.url) {
  const fallbacks = await generateSourceMediaFallbacks();
  const entries = Object.values(fallbacks.sources).reduce(
    (collectionTotal, locales) =>
      collectionTotal +
      Object.values(locales).reduce(
        (localeTotal, slugs) => localeTotal + Object.keys(slugs).length,
        0,
      ),
    0,
  );
  console.log(`Generated source-media fallbacks for ${entries} localized entries.`);
}
