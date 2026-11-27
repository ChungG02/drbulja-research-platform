import handler, { createScheduledHandler, PluginBridge } from "@emdash-cms/cloudflare/worker";
import {
	runScheduledChatbotSync,
	type ScheduledChatbotBindings,
} from "@queries/chatbot";
import {
	expireLegacySiteLocalePreferenceCookie,
	isSiteLocale,
	SITE_LOCALE_PREFERENCE_COOKIE,
	SITE_LOCALE_PREFERENCE_PARAM,
	SITE_LOCALES,
	siteLocalePreferenceCookie,
	siteLocaleFromAcceptLanguage,
	type SiteLocale,
} from "./site/config/locale";
import {
	homeHref,
	isStructuralPublicPath,
	localizePath,
	translationHref,
} from "./site/config/url-policy";
import { geoLocaleForVisitor } from "./site/config/country-locale-policy";
import {
  wordpressInternalRoute,
  wordpressRedirectForPath,
  wordpressRouteForPath,
} from "./site/config/wordpress-permalinks";

export { PluginBridge };

const emdashScheduledHandler = createScheduledHandler();
const DEFAULT_SITE_ORIGIN = "https://drbulja.chungg02.workers.dev";

interface RequestHeadersLike {
	get(name: string): string | null;
}

interface LocaleRequestLike {
	method: string;
	headers: RequestHeadersLike;
}

function isEnabledSiteLocale(value: unknown): value is SiteLocale {
	return isSiteLocale(value) && SITE_LOCALES.includes(value);
}

function localeFromCookieHeader(cookieHeader: string | null): SiteLocale | null {
	if (!cookieHeader) return null;

	for (const part of cookieHeader.split(";")) {
		const separator = part.indexOf("=");
		if (separator < 0) continue;
		const name = part.slice(0, separator).trim();
		if (name !== SITE_LOCALE_PREFERENCE_COOKIE) continue;

		const value = part.slice(separator + 1).trim();
		return isEnabledSiteLocale(value) ? value : null;
	}

	return null;
}

function localePrefixFromPath(pathname: string): SiteLocale | null {
	const firstSegment = pathname.split("/").filter(Boolean)[0];
	return isEnabledSiteLocale(firstSegment) && firstSegment !== "en"
		? firstSegment
		: null;
}

function isPublicHtmlNavigation(request: LocaleRequestLike): boolean {
	if (request.method !== "GET") return false;
	if (!request.headers.get("accept")?.toLowerCase().includes("text/html")) {
		return false;
	}

	const destination = request.headers.get("sec-fetch-dest");
	if (destination && destination !== "document") return false;

	const userAgent = request.headers.get("user-agent") ?? "";
	return !/(?:bot|crawler|spider|slurp|preview|lighthouse)/i.test(userAgent);
}

function cloudflareCountry(request: unknown): string | null {
	const country = (
		request as { readonly cf?: { readonly country?: string | null } }
	).cf?.country;
	return typeof country === "string" ? country : null;
}

function localeRedirect(url: URL, locale?: SiteLocale): Response {
	const headers = new Headers({
		"Cache-Control": "private, no-store",
		Location: url.toString(),
		Vary: "Cookie",
	});
	headers.append(
		"Set-Cookie",
		expireLegacySiteLocalePreferenceCookie(url.protocol === "https:"),
	);
	if (locale) {
		headers.append(
			"Set-Cookie",
			siteLocalePreferenceCookie(locale, url.protocol === "https:"),
		);
	}

	return new Response(null, { status: 302, headers });
}

function firstNavigationLocaleRedirect(
	request: LocaleRequestLike,
	incoming: URL,
): Response | null {
	if (!isPublicHtmlNavigation(request)) return null;

	const selectedValue = incoming.searchParams.get(
		SITE_LOCALE_PREFERENCE_PARAM,
	);
	if (selectedValue !== null) {
		incoming.searchParams.delete(SITE_LOCALE_PREFERENCE_PARAM);
		return localeRedirect(
			incoming,
			isEnabledSiteLocale(selectedValue) ? selectedValue : undefined,
		);
	}

	const pathLocale = localePrefixFromPath(incoming.pathname);
	const cookieLocale = localeFromCookieHeader(request.headers.get("cookie"));

	// A directly requested localized URL is an explicit user choice and wins
	// for this request. Only the language switcher's `set_locale` parameter may
	// persist a manual preference; a localized URL reached through geo routing
	// must never become a year-long manual cookie.
	if (pathLocale) {
		return null;
	}

	if (!isStructuralPublicPath(incoming.pathname)) return null;

	const countryLocale = geoLocaleForVisitor(
		cloudflareCountry(request),
		siteLocaleFromAcceptLanguage(request.headers.get("accept-language")),
	);
	const preferredLocale = cookieLocale ?? countryLocale;
	if (!preferredLocale || !isEnabledSiteLocale(preferredLocale)) {
		return null;
	}

	const preferredPath =
		incoming.pathname === "/"
			? homeHref(preferredLocale)
			: localizePath(incoming.pathname, preferredLocale);
	const alreadyPreferred = preferredPath === incoming.pathname;

	if (alreadyPreferred) return null;

	incoming.pathname = preferredPath;
	// Automatic country selection and an existing manual preference may route
	// the request, but neither case creates/replaces a manual preference here.
	return localeRedirect(incoming);
}

export default {
	...handler,
	async fetch(request, env, context) {
		if (request.method === "GET" || request.method === "HEAD") {
			const incoming = new URL(request.url);
			const localeResponse = firstNavigationLocaleRedirect(request, incoming);
			if (localeResponse) return localeResponse;

			const redirectTo = wordpressRedirectForPath(incoming.pathname);
			if (redirectTo) {
				incoming.pathname = redirectTo;
				return Response.redirect(incoming, 301);
			}

			const internalRoute = wordpressInternalRoute(incoming.pathname);
			if (internalRoute) {
				const canonical = wordpressRouteForPath(incoming.pathname);
				if (canonical && incoming.pathname !== canonical.canonicalPath) {
					incoming.pathname = canonical.canonicalPath;
					return Response.redirect(incoming, 301);
				}

				// The already-bootstrapped D1 may still contain redirects imported
				// from the OLD seed (WordPress -> /posts). Route canonical requests
				// to the existing EmDash detail renderer before those rules run.
				incoming.pathname = internalRoute;
				const internalRequest = new Request(incoming, request);
				internalRequest.headers.set("x-wordpress-internal-rewrite", "1");
				return handler.fetch!(
					internalRequest as Parameters<NonNullable<typeof handler.fetch>>[0],
					env,
					context,
				);
			}
		}
		return handler.fetch!(request, env, context);
	},
	scheduled(controller, env, context) {
		emdashScheduledHandler(controller, env, context);

		const bindings = env as ScheduledChatbotBindings;
		const origin = bindings.EMDASH_SITE_URL?.trim() || DEFAULT_SITE_ORIGIN;

		context.waitUntil(
			runScheduledChatbotSync(bindings, {
				origin,
				sourcePath: (locale, collection, slug) => {
					if (!isSiteLocale(locale) || !SITE_LOCALES.includes(locale)) {
						throw new Error("Invalid chatbot cron locale");
					}

					return collection === "pages" && slug === "home"
						? homeHref(locale)
						: translationHref(collection, slug, locale);
				},
			}).catch((error) => {
				console.error("[chatbot cron] Scheduled sync failed", {
					errorName: error instanceof Error ? error.name : "unknown",
				});
			}),
		);
	},
} satisfies ExportedHandler;
