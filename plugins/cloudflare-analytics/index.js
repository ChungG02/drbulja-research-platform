import { definePlugin } from "emdash";
import { loadAnalytics, normalizePath, resolveDateRange } from "./analytics.js";
import { enrichAnalyticsContent, invalidateContentTitleIndex } from "./content.js";

const ID = "cloudflare-web-analytics";
const VERSION = "1.0.0";
const ADMIN_ENTRY = "@chungg02/emdash-cloudflare-analytics/admin";
const ADMIN_PAGES = [{ path: "/analytics", label: "Website Analytics", icon: "chart-line" }];

// EmDash imports this descriptor at build time. Do not read secrets here.
export function cloudflareAnalyticsPlugin(options) {
  return {
    id: ID,
    version: VERSION,
    format: "native",
    entrypoint: "@chungg02/emdash-cloudflare-analytics",
    options,
    capabilities: ["content:read", "taxonomies:read"],
    adminEntry: ADMIN_ENTRY,
    adminPages: ADMIN_PAGES,
  };
}

// EmDash loads this factory at runtime. Private plugin route is admin-only.
export function createPlugin({
  accountTag,
  hostname,
  collections = ["posts", "pages", "products", "services"],
  locales = ["en"],
  defaultLocale = "en",
} = {}) {
  return definePlugin({
    id: ID,
    version: VERSION,
    capabilities: ["content:read", "taxonomies:read"],
    admin: {
      entry: ADMIN_ENTRY,
      pages: ADMIN_PAGES,
    },
    hooks: {
      "content:afterSave": async () => invalidateContentTitleIndex(),
      "content:afterDelete": async () => invalidateContentTitleIndex(),
    },
    routes: {
      analytics: {
        methods: ["GET"],
        permission: "plugins:manage",
        handler: async (ctx) => {
          const startedAt = Date.now();
          const requestUrl = new URL(ctx.request?.url || "https://emdash.local/");
          const submitted = {
            period: requestUrl.searchParams.get("period") || "7",
            from: requestUrl.searchParams.get("from") || undefined,
            to: requestUrl.searchParams.get("to") || undefined,
            path: requestUrl.searchParams.get("path") || "",
          };

          try {
            const range = resolveDateRange(submitted);
            const path = normalizePath(submitted.path, hostname);
            // process.env is populated from Cloudflare Worker Secrets when
            // nodejs_compat is enabled; this credential never goes to a browser.
            const token = process.env.CF_ANALYTICS_API_TOKEN;
            const result = await loadAnalytics({ token, accountTag, hostname, range, path });
            await enrichAnalyticsContent(result, ctx, {
              collections,
              locales,
              defaultLocale,
            });
            return {
              hostname,
              range,
              path,
              generatedAt: new Date().toISOString(),
              durationMs: Date.now() - startedAt,
              result,
            };
          } catch (cause) {
            return {
              hostname,
              range: resolveDateRange(),
              path: submitted.path,
              generatedAt: new Date().toISOString(),
              durationMs: Date.now() - startedAt,
              error: cause instanceof Error ? cause.message : String(cause),
            };
          }
        },
      },
    },
  });
}

export default createPlugin;
