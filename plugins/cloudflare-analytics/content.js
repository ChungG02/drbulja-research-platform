const DEFAULT_COLLECTIONS = ["posts", "pages", "products", "services"];
const TAXONOMIES = ["category", "tag", "type", "line"];
const INDEX_TTL_MS = 5 * 60 * 1_000;

let cachedContentIndex = null;
let cachedTaxonomyIndex = null;
let cacheExpiresAt = 0;

const COLLECTION_LABELS = {
  posts: "Post",
  pages: "Page",
  products: "Product",
  services: "Service",
};

const STRUCTURAL_TITLES = new Map([
  ["/", { title: "Homepage", contentType: "System page" }],
  ["/posts", { title: "All posts", contentType: "Archive page" }],
  ["/products", { title: "All products", contentType: "Archive page" }],
  ["/services", { title: "All services", contentType: "Archive page" }],
  ["/search", { title: "Search", contentType: "System page" }],
]);

function normalizePublicPath(path) {
  if (typeof path !== "string" || !path) return "/";
  const pathname = path.split(/[?#]/, 1)[0].replace(/\/{2,}/g, "/");
  return pathname.length > 1 ? pathname.replace(/\/+$/, "") : "/";
}

function decodeSegment(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function pathParts(path, localeSet, defaultLocale) {
  const normalized = normalizePublicPath(path);
  const segments = normalized.split("/").filter(Boolean).map(decodeSegment);
  const locale = localeSet.has(segments[0]) ? segments.shift() : defaultLocale;
  return { normalized, segments, locale };
}

function entryKey(collection, locale, slug) {
  return `${collection}:${locale || ""}:${slug}`;
}

function slugKey(locale, slug) {
  return `${locale || ""}:${slug}`;
}

async function listPublishedContent(content, collection) {
  const items = [];
  let cursor;
  do {
    const page = await content.list(collection, {
      limit: 100,
      cursor,
      where: { status: "published" },
    });
    items.push(...page.items);
    cursor = page.cursor;
  } while (cursor);
  return items;
}

async function buildContentIndex(ctx, collections) {
  const byCollectionSlug = new Map();
  const bySlug = new Map();
  const settled = await Promise.allSettled(
    collections.map(async (collection) => ({
      collection,
      items: await listPublishedContent(ctx.content, collection),
    })),
  );

  for (const result of settled) {
    if (result.status !== "fulfilled") continue;
    const { collection, items } = result.value;
    for (const item of items) {
      const slug = typeof item.slug === "string" && item.slug
        ? item.slug
        : typeof item.data?.slug === "string"
          ? item.data.slug
          : null;
      const title = typeof item.data?.title === "string" ? item.data.title.trim() : "";
      if (!slug || !title) continue;
      const entry = {
        id: item.id,
        title,
        collection,
        contentType: COLLECTION_LABELS[collection] || collection,
        locale: item.locale || null,
        status: item.status,
        slug,
      };
      byCollectionSlug.set(entryKey(collection, entry.locale, entry.slug), entry);
      const key = slugKey(entry.locale, entry.slug);
      const existing = bySlug.get(key) ?? [];
      existing.push(entry);
      bySlug.set(key, existing);
    }
  }
  return { byCollectionSlug, bySlug };
}

async function buildTaxonomyIndex(ctx) {
  const index = new Map();
  if (!ctx.taxonomies) return index;
  const settled = await Promise.allSettled(
    TAXONOMIES.map(async (taxonomy) => ({
      taxonomy,
      terms: await ctx.taxonomies.getTerms(taxonomy),
    })),
  );
  for (const result of settled) {
    if (result.status !== "fulfilled") continue;
    for (const term of result.value.terms) {
      index.set(
        `${result.value.taxonomy}:${term.locale || ""}:${term.slug}`,
        { title: term.label, taxonomy: result.value.taxonomy, locale: term.locale || null },
      );
    }
  }
  return index;
}

async function getIndexes(ctx, collections) {
  if (cachedContentIndex && Date.now() < cacheExpiresAt) {
    return { content: cachedContentIndex, taxonomies: cachedTaxonomyIndex ?? new Map() };
  }
  const [content, taxonomies] = await Promise.all([
    buildContentIndex(ctx, collections),
    buildTaxonomyIndex(ctx),
  ]);
  cachedContentIndex = content;
  cachedTaxonomyIndex = taxonomies;
  cacheExpiresAt = Date.now() + INDEX_TTL_MS;
  return { content, taxonomies };
}

export function invalidateContentTitleIndex() {
  cachedContentIndex = null;
  cachedTaxonomyIndex = null;
  cacheExpiresAt = 0;
}

function collectionFromSegments(segments) {
  return Object.hasOwn(COLLECTION_LABELS, segments[0]) ? segments[0] : null;
}

function resolveTitle(path, indexes, localeSet, defaultLocale) {
  const { normalized, segments, locale } = pathParts(path, localeSet, defaultLocale);
  const structuralPath = localeSet.has(normalized.split("/").filter(Boolean)[0])
    ? `/${segments.join("/")}` || "/"
    : normalized;
  const structural = STRUCTURAL_TITLES.get(structuralPath);
  if (structural) {
    return { ...structural, locale, collection: null, status: "published", matched: true };
  }

  const taxonomy = TAXONOMIES.includes(segments[0]) ? segments[0] : null;
  if (taxonomy && segments[1]) {
    const term = indexes.taxonomies.get(`${taxonomy}:${locale}:${segments[1]}`)
      ?? indexes.taxonomies.get(`${taxonomy}:${defaultLocale}:${segments[1]}`);
    if (term) {
      return {
        title: term.title,
        contentType: `${taxonomy} taxonomy`,
        locale: term.locale,
        collection: null,
        status: "published",
        matched: true,
      };
    }
  }

  const slug = segments.at(-1);
  if (!slug) {
    return {
      title: "Non-CMS page",
      contentType: "Other URL",
      locale,
      collection: null,
      status: null,
      matched: false,
    };
  }
  const collection = collectionFromSegments(segments);
  let entry = collection
    ? indexes.content.byCollectionSlug.get(entryKey(collection, locale, slug))
    : null;
  if (!entry && collection) {
    entry = indexes.content.byCollectionSlug.get(entryKey(collection, defaultLocale, slug));
  }
  if (!entry) {
    const candidates = indexes.content.bySlug.get(slugKey(locale, slug))
      ?? indexes.content.bySlug.get(slugKey(defaultLocale, slug))
      ?? [];
    entry = candidates[0];
  }
  if (entry) return { ...entry, matched: true };

  return {
    title: "Non-CMS page",
    contentType: "Other URL",
    locale,
    collection: null,
    status: null,
    matched: false,
  };
}

export async function enrichAnalyticsContent(result, ctx, options = {}) {
  const collections = Array.isArray(options.collections) && options.collections.length
    ? options.collections
    : DEFAULT_COLLECTIONS;
  const locales = Array.isArray(options.locales) && options.locales.length
    ? options.locales
    : [options.defaultLocale || "en"];
  const defaultLocale = options.defaultLocale || locales[0] || "en";
  const localeSet = new Set(locales);

  if (!ctx.content) {
    result.warnings.push("Content titles could not be resolved because the plugin does not have CMS read access.");
    return result;
  }

  try {
    const indexes = await getIndexes(ctx, collections);
    const enrich = (item) => ({
      ...item,
      ...resolveTitle(item.path, indexes, localeSet, defaultLocale),
    });
    result.topPages = result.topPages.map(enrich);
    result.contentEntries = result.topPages.filter(
      (item) => item.matched && typeof item.collection === "string" && item.collection.length > 0,
    );
    result.vitalPages = result.vitalPages.map(enrich);
    if (result.selectedPath) result.selectedPath = enrich(result.selectedPath);
    const matched = result.topPages.filter((item) => item.matched).length;
    result.contentMatch = {
      matched,
      total: result.topPages.length,
      rate: result.topPages.length ? matched / result.topPages.length : 1,
    };
    if (matched < result.topPages.length) {
      result.warnings.push(
        `${result.topPages.length - matched} top URLs could not be matched to CMS entries; their paths remain available as secondary metadata.`,
      );
    }
  } catch (error) {
    result.warnings.push(
      `Content title resolution failed: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  return result;
}
