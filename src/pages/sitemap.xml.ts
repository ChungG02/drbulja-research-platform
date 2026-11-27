import type { APIRoute } from "astro";
import { getEmDashCollection, getSeoMeta } from "emdash";
import { SITE_LOCALES } from "@site/config/locale";
import { loadTranslationAnchor } from "@queries/translation-anchor";
import {
  absoluteUrl,
  collectionIndexHref,
  entryHref,
  homeHref,
  type RoutableCollection,
} from "@site/config/url-policy";

export const prerender = false;

const COLLECTIONS = ["pages", "posts", "products", "services"] as const;

const escapeXml = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

/**
 * EmDash's default sitemap uses /{collection}/{slug}; migrated DrBulja
 * entries have individual, WordPress-authentic root paths instead.
 * Produce one sitemap from the live published collections and URL policy.
 */
export const GET: APIRoute = async ({ url }) => {
  const paths = new Set<string>();

  try {
    for (const locale of SITE_LOCALES) {
      const home = await loadTranslationAnchor("pages", "home", locale);
      if (home.error) throw home.error;
      // A missing published homepage means this locale has not been released.
      // Never expose unpublished/missing translated URLs in the sitemap.
      if (!home.entry || home.fallbackLocale) continue;
      paths.add(homeHref(locale));
      for (const index of ["posts", "products", "services"] as const) {
        paths.add(collectionIndexHref(index, locale));
      }
      for (const collection of COLLECTIONS) {
      let cursor: string | undefined;
      const seenCursors = new Set<string>();
      do {
        const result = await getEmDashCollection(collection, {
          locale,
          limit: 100,
          ...(cursor ? { cursor } : {}),
        });
        if (result.error) throw result.error;

        for (const entry of result.entries) {
          // The client Homepage is rendered at /, not /pages/home.
          if (collection === "pages" && entry.data.id === home.entry.data.id) continue;
          const href = entryHref(collection as RoutableCollection, entry, locale);
          const seo = getSeoMeta(entry, { siteUrl: url.origin, path: href });
          if (seo.robots?.includes("noindex")) continue;
          const selectedUrl = new URL(seo.canonical || href, url.origin);
          if (selectedUrl.origin !== url.origin) continue;
          paths.add(`${selectedUrl.pathname}${selectedUrl.search}`);
        }

        cursor = result.nextCursor;
        if (cursor && seenCursors.has(cursor)) {
          throw new Error(`Repeated sitemap cursor for ${collection}`);
        }
        if (cursor) seenCursors.add(cursor);
      } while (cursor);
      }
    }

    const content = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      ...[...paths].sort().map(
        (path) => `  <url><loc>${escapeXml(absoluteUrl(path, url.origin))}</loc></url>`,
      ),
      "</urlset>",
    ].join("\n");

    return new Response(content, {
      headers: {
        "Content-Type": "application/xml; charset=utf-8",
        "Cache-Control": "public, max-age=1800",
      },
    });
  } catch (error) {
    console.error("[sitemap] Unable to query EmDash content", error);
    return new Response("Unable to generate sitemap", { status: 500 });
  }
};
