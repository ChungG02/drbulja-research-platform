import importedPermalinks from "./wordpress-permalinks.json";

/**
 * Original WordPress paths, keyed by the EmDash collection and internal slug.
 * Generated from the WXR <link> values, never reconstructed from post IDs.
 * Pure data lookup: usable by Astro URLs and the Cloudflare Worker entrypoint.
 */
export type WordPressCollection = "pages" | "posts" | "products" | "services";

export interface WordPressRoute {
  collection: WordPressCollection;
  slug: string;
  canonicalPath: string;
}

const permalinkByCollection = importedPermalinks as Record<
  WordPressCollection,
  Record<string, string>
>;

const routesByPath = new Map<string, WordPressRoute>();
const routesByInternalPath = new Map<string, WordPressRoute>();

for (const collection of Object.keys(permalinkByCollection) as WordPressCollection[]) {
  for (const [slug, canonicalPath] of Object.entries(
    permalinkByCollection[collection],
  )) {
    const route = { collection, slug, canonicalPath };
    routesByPath.set(canonicalPath, route);
    routesByInternalPath.set(`/${collection}/${slug}/`, route);
  }
}

const normalize = (path: string) =>
  path === "/" ? path : `${path.replace(/\/+$/, "")}/`;

export function wordpressCanonicalPath(
  collection: string,
  slug: string,
): string | undefined {
  return permalinkByCollection[collection as WordPressCollection]?.[slug];
}

export function wordpressRouteForPath(path: string): WordPressRoute | undefined {
  return routesByPath.get(normalize(path));
}

/** Old collection-prefixed URL -> authoritative WordPress permalink. */
export function wordpressRedirectForPath(path: string): string | undefined {
  const normalized = normalize(path);
  const route = routesByInternalPath.get(normalized);
  if (route && route.canonicalPath !== path) return route.canonicalPath;

  // WordPress service details already live under /services/{slug}/. A missing
  // slash is still non-canonical even though the route name is unchanged.
  const canonicalService = routesByPath.get(normalized);
  if (canonicalService?.collection === "services" && normalized !== path) {
    return canonicalService.canonicalPath;
  }
  if (normalized === "/services/services/" && path !== "/services/") {
    return "/services/";
  }
  return undefined;
}

/** Only these WordPress permalinks need a nested EmDash route underneath. */
export function wordpressInternalRoute(path: string): string | undefined {
  const route = wordpressRouteForPath(path);
  if (!route || route.collection === "services") return undefined;
  return `/${route.collection}/${encodeURIComponent(route.slug)}/`;
}
