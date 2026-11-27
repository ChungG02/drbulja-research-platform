import type { TaxonomyTerm } from "emdash";

/** Find the EN taxonomy identity behind a localized term without comparing slugs. */
export function sourceTermSlug(
  sourceTerms: readonly TaxonomyTerm[],
  localizedTerm: Pick<TaxonomyTerm, "translationGroup" | "id" | "slug">,
): string | null {
  const group = localizedTerm.translationGroup ?? localizedTerm.id;
  const match = sourceTerms.find(
    (term) => (term.translationGroup ?? term.id) === group,
  );
  return match?.slug ?? null;
}
