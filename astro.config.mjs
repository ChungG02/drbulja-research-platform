import { defineConfig, fontProviders } from "astro/config";
import { cloudflareAnalyticsPlugin } from "@chungg02/emdash-cloudflare-analytics";

// Keep runtime integrations on Node's native ESM loader. Vite's config module
// runner otherwise evaluates transitive CommonJS entries as ESM under workerd.
const cloudflareAdapterModule = "@astrojs/cloudflare";
const cloudflareCacheModule = "@astrojs/cloudflare/cache";
const reactIntegrationModule = "@astrojs/react";
const emdashCloudflareModule = "@emdash-cms/cloudflare";
const emdashAstroModule = "emdash/astro";
const nativeImport = new Function("specifier", "return import(specifier)");
const [
  { default: cloudflare },
  { cacheCloudflare },
  { default: react },
  { d1, r2, sandbox },
  { default: emdash },
] = await Promise.all([
  nativeImport(cloudflareAdapterModule),
  nativeImport(cloudflareCacheModule),
  nativeImport(reactIntegrationModule),
  nativeImport(emdashCloudflareModule),
  nativeImport(emdashAstroModule),
]);

const siteI18n = {
  defaultLocale: "en",
  locales: ["en", "fr", "de", "es", "ja", "ko", "zh"],
};

const localizedPublicRouteRegistry = [
  { pattern: "", entrypoint: "./src/pages/index.astro" },
  { pattern: "[slug]", entrypoint: "./src/pages/[slug].astro" },
  { pattern: "posts", entrypoint: "./src/pages/posts/index.astro" },
  { pattern: "posts/[slug]", entrypoint: "./src/pages/posts/[slug].astro" },
  { pattern: "pages/[slug]", entrypoint: "./src/pages/pages/[slug].astro" },
  { pattern: "products", entrypoint: "./src/pages/products/index.astro" },
  {
    pattern: "products/[slug]",
    entrypoint: "./src/pages/products/[slug].astro",
  },
  { pattern: "services", entrypoint: "./src/pages/services/index.astro" },
  { pattern: "services/[slug]", entrypoint: "./src/pages/services/[slug].astro" },
  {
    pattern: "category/[slug]",
    entrypoint: "./src/pages/category/[slug].astro",
  },
  { pattern: "tag/[slug]", entrypoint: "./src/pages/tag/[slug].astro" },
  { pattern: "type/[slug]", entrypoint: "./src/pages/type/[slug].astro" },
  { pattern: "line/[slug]", entrypoint: "./src/pages/line/[slug].astro" },
  { pattern: "search", entrypoint: "./src/pages/search.astro" },
  { pattern: "rss.xml", entrypoint: "./src/pages/rss.xml.ts" },
];

function localizedPublicRoutes({ defaultLocale, locales }) {
  return {
    name: "intelcloud-localized-public-routes",

    hooks: {
      "astro:config:setup": ({ injectRoute, logger }) => {
        if (!locales.every((locale) => typeof locale === "string")) {
          throw new Error(
            "IntelCloud localized public routes currently require string locale codes.",
          );
        }

        const localizedLocales = locales.filter(
          (locale) => locale !== defaultLocale,
        );

        for (const locale of localizedLocales) {
          for (const route of localizedPublicRouteRegistry) {
            const pattern = route.pattern
              ? `/${locale}/${route.pattern}`
              : `/${locale}`;

            injectRoute({
              pattern,
              entrypoint: new URL(route.entrypoint, import.meta.url),
              prerender: false,
            });
          }

          logger.info(
            `Injected ${localizedPublicRouteRegistry.length} public routes for "${locale}"`,
          );
        }
      },
    },
  };
}

export default defineConfig({
  output: "server",
  server: { allowedHosts: ["terminal.local"] },
  adapter: cloudflare(),
  cache: { provider: cacheCloudflare() },
  i18n: siteI18n,
  image: {
    layout: "constrained",
    responsiveStyles: true,
  },
  integrations: [
    react(),
    localizedPublicRoutes(siteI18n),
    emdash({
      database: d1({ binding: "DB", session: "auto" }),
      storage: r2({ binding: "MEDIA" }),
      sandboxRunner: sandbox(),
      marketplace: "https://marketplace.emdashcms.com",
      // Native admin extension: reads CF_ANALYTICS_API_TOKEN only at runtime.
      plugins: [
        cloudflareAnalyticsPlugin({
          accountTag: "fc2f99e0baf3d7c624547003aa9bf9e7",
          hostname: "drbulja.chungg02.workers.dev",
          collections: ["posts", "pages", "products", "services"],
          locales: siteI18n.locales,
          defaultLocale: siteI18n.defaultLocale,
        }),
      ],
    }),
  ],
  fonts: [
    {
      provider: fontProviders.google(),
      name: "Noto Serif",
      cssVariable: "--font-noto-serif",
      weights: [400, 600, 700],
      styles: ["normal"],
      subsets: ["latin", "vietnamese"],
      fallbacks: ["Georgia", "serif"],
    },
    {
      provider: fontProviders.google(),
      name: "JetBrains Mono",
      cssVariable: "--font-jetbrains-mono",
      weights: [400, 500],
      styles: ["normal"],
      subsets: ["latin"],
      fallbacks: ["monospace"],
    },
  ],
  devToolbar: { enabled: false },
});
