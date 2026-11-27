import {
  getEmDashCollection,
  getTaxonomyTermsWithCacheHint,
  getTermsForEntries,
} from "emdash";
import { mergeCacheHints } from "../_shared/cache";

type CollectionName = Parameters<typeof getEmDashCollection>[0];
type CollectionQuery = NonNullable<Parameters<typeof getEmDashCollection>[1]>;
type TermsByEntry = Awaited<ReturnType<typeof getTermsForEntries>>;

export type ListingOptions = CollectionQuery & {
  /**
   * Taxonomies to batch-load for returned entries.
   * This enriches query results but does not resolve public URLs.
   */
  includeTerms?: readonly string[];
};

export type NumberedListingOptions = Omit<
  CollectionQuery,
  "cursor" | "offset" | "limit"
> & {
  page: number;
  pageSize: number;
};

const EMPTY_TERMS = new Map() as TermsByEntry;

function noTerms(_taxonomy: string, entryId: string) {
  return EMPTY_TERMS.get(entryId) ?? [];
}

/**
 * Shared Platform orchestration for collection listings.
 *
 * The collection query owns the request locale. Taxonomy enrichment must use
 * the same locale so translated terms resolve consistently with the entries.
 */
export async function loadListing<TCollection extends CollectionName>(
  collection: TCollection,
  options: ListingOptions = {},
) {
  const { includeTerms = [], ...query } = options;
  const locale = typeof query.locale === "string" ? query.locale : undefined;

  const result = await getEmDashCollection(collection, query);

  if (
    result.error ||
    result.entries.length === 0 ||
    includeTerms.length === 0
  ) {
    return { ...result, getTerms: noTerms };
  }

  const entryIds = result.entries.map((entry) => entry.data.id as string);

  try {
    const taxonomies = await Promise.all(
      [...new Set(includeTerms)].map(async (taxonomy) => {
        const [termsByEntry, termList] = await Promise.all([
          getTermsForEntries(
            collection,
            entryIds,
            taxonomy,
            locale ? { locale } : undefined,
          ),
          getTaxonomyTermsWithCacheHint(taxonomy, {
            includeCounts: false,
            ...(locale ? { locale } : {}),
          }),
        ]);

        return { taxonomy, termsByEntry, cacheHint: termList.cacheHint };
      }),
    );

    const termsByTaxonomy = new Map<string, TermsByEntry>(
      taxonomies.map(({ taxonomy, termsByEntry }) => [taxonomy, termsByEntry]),
    );

    return {
      ...result,
      cacheHint: mergeCacheHints(
        result.cacheHint,
        ...taxonomies.map(({ cacheHint }) => cacheHint),
      ),
      getTerms(taxonomy: string, entryId: string) {
        return termsByTaxonomy.get(taxonomy)?.get(entryId) ?? [];
      },
    };
  } catch (cause) {
    const error =
      cause instanceof Error
        ? cause
        : new Error("Failed to enrich listing taxonomy terms", { cause });

    return { ...result, error, getTerms: noTerms };
  }
}

/**
 * Load an exact numbered archive page.
 *
 * EmDash exposes cursor/offset pagination but no public total-count result.
 * Numbered navigation needs the exact last page, so this capability loads the
 * matching result set once, then slices it for presentation. Request/cache
 * deduplication still applies inside EmDash.
 */
export async function loadNumberedListing<TCollection extends CollectionName>(
  collection: TCollection,
  options: NumberedListingOptions,
) {
  const { page, pageSize, ...query } = options;
  const safePage = Number.isSafeInteger(page) && page > 0 ? page : 1;
  const safePageSize =
    Number.isSafeInteger(pageSize) && pageSize > 0 ? pageSize : 10;
  const result = await getEmDashCollection(collection, query);
  const totalItems = result.entries.length;
  const totalPages = Math.ceil(totalItems / safePageSize);
  const start = (safePage - 1) * safePageSize;

  return {
    ...result,
    entries: result.entries.slice(start, start + safePageSize),
    nextCursor: undefined,
    hasMore: safePage < totalPages,
    page: safePage,
    pageSize: safePageSize,
    totalItems,
    totalPages,
    outOfRange: safePage > 1 && safePage > totalPages,
  };
}
