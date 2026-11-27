import { getEmDashEntry, getTranslations } from "emdash";
import { mergeCacheHints } from "../_shared/cache";

/**
 * Resolve a fixed English identity (Home, About, Services index) to its real
 * published sibling slug. Translated detail pages must never be queried with
 * the English slug or silently fall back to English content.
 */
export async function loadTranslationAnchor(
  collection: "pages" | "services",
  englishSlug: string,
  locale: string,
) {
  const source = await getEmDashEntry(collection, englishSlug, { locale: "en" });
  if (source.error || !source.entry || locale === "en") return source;

  const group = await getTranslations(collection, source.entry.data.id);
  if (group.error) {
    return { ...source, entry: null, error: group.error };
  }

  const sibling = group.translations.find(
    (item) => item.locale === locale && item.status === "published" && item.slug,
  );
  if (!sibling?.slug) return { ...source, entry: null };

  const translated = await getEmDashEntry(collection, sibling.slug, { locale });
  return {
    ...translated,
    cacheHint: mergeCacheHints(source.cacheHint, translated.cacheHint),
  };
}
