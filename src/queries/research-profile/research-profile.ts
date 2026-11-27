import { loadTranslationAnchor } from "@queries/translation-anchor";
import { mergeCacheHints } from "../_shared/cache";

type TranslationAnchorResult = Awaited<
  ReturnType<typeof loadTranslationAnchor>
>;

/** Biography is owned by About; its portrait is the real image owned by Home. */
export async function loadResearchProfile(
  locale: string,
  portraitResult?: TranslationAnchorResult,
) {
  const [about, home] = await Promise.all([
    loadTranslationAnchor("pages", "about", locale),
    portraitResult ?? loadTranslationAnchor("pages", "home", locale),
  ]);
  return {
    ...about,
    error: about.error ?? home.error,
    portraitEntry: home.fallbackLocale ? null : home.entry,
    cacheHint: mergeCacheHints(about.cacheHint, home.cacheHint),
  };
}
