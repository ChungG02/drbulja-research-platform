import { i18n } from "astro:config/client";

/**
 * Locale contract của Platform.
 *
 * `astro.config.mjs` là nguồn sự thật cho locale đang bật của từng site.
 * File này chỉ ánh xạ locale được Platform hỗ trợ sang Intl/RSS metadata và
 * cung cấp các helper runtime dùng chung. Public routes luôn resolve locale từ
 * `Astro.currentLocale`; presentation không tự suy locale từ pathname.
 */

// Keep legacy VI metadata available for existing content tools without
// exposing it in the active seven-language public locale selector.
export const SUPPORTED_SITE_LOCALES = ["vi", "en", "fr", "de", "es", "ja", "ko", "zh"] as const;
export type SiteLocale = (typeof SUPPORTED_SITE_LOCALES)[number];

interface LocaleConfig {
	intl: string;
	rssLanguage: string;
}

const LOCALE_CONFIG: Record<SiteLocale, LocaleConfig> = {
	vi: { intl: "vi-VN", rssLanguage: "vi-vn" },
	en: { intl: "en-US", rssLanguage: "en-us" },
	fr: { intl: "fr-FR", rssLanguage: "fr-fr" },
	de: { intl: "de-DE", rssLanguage: "de-de" },
	es: { intl: "es-ES", rssLanguage: "es-es" },
	ja: { intl: "ja-JP", rssLanguage: "ja-jp" },
	ko: { intl: "ko-KR", rssLanguage: "ko-kr" },
	zh: { intl: "zh-CN", rssLanguage: "zh-cn" },
};

export function isSiteLocale(value: unknown): value is SiteLocale {
	return (
		typeof value === "string" &&
		(SUPPORTED_SITE_LOCALES as readonly string[]).includes(value)
	);
}

/** Highest-q enabled site locale advertised by the visitor's browser. */
export function siteLocaleFromAcceptLanguage(
	header: string | null | undefined,
): SiteLocale | null {
	if (!header) return null;

	const candidates = header
		.split(",")
		.map((part, index) => {
			const [languageRange, ...parameters] = part.trim().split(";");
			const locale = languageRange?.split("-")[0]?.toLowerCase();
			const qualityParameter = parameters.find((parameter) =>
				parameter.trim().toLowerCase().startsWith("q="),
			);
			const quality = qualityParameter
				? Number(qualityParameter.trim().slice(2))
				: 1;

			return { locale, quality, index };
		})
		.filter(
			(candidate): candidate is {
				locale: SiteLocale;
				quality: number;
				index: number;
			} =>
				isSiteLocale(candidate.locale) &&
				SITE_LOCALES.includes(candidate.locale) &&
				Number.isFinite(candidate.quality) &&
				candidate.quality > 0,
		)
		.sort((a, b) => b.quality - a.quality || a.index - b.index);

	return candidates[0]?.locale ?? null;
}

const configuredLocales = (i18n?.locales ?? []).flatMap((locale) => {
	if (typeof locale === "string") return [locale];
	return locale.codes ?? [];
});

const unsupportedLocales = configuredLocales.filter(
	(locale) => !isSiteLocale(locale),
);

if (unsupportedLocales.length > 0) {
	throw new Error(
		`Unsupported IntelCloud locale(s): ${unsupportedLocales.join(", ")}. ` +
			`Add locale metadata and Platform messages before enabling them.`,
	);
}

const enabledLocales = configuredLocales.filter(isSiteLocale);

/** Locale đang bật cho site; lấy trực tiếp từ Astro i18n config. */
export const SITE_LOCALES: readonly SiteLocale[] =
	enabledLocales.length > 0 ? enabledLocales : ["en"];

/** Default locale đang bật cho site. */
export const DEFAULT_SITE_LOCALE: SiteLocale =
	isSiteLocale(i18n?.defaultLocale) && SITE_LOCALES.includes(i18n.defaultLocale)
		? i18n.defaultLocale
		: SITE_LOCALES[0];

/** Persistent manual locale selection shared by the shell and Worker. */
export const SITE_LOCALE_PREFERENCE_COOKIE = "drbulja_manual_locale";
/** Retired cookie that mixed automatic IP detection with manual selection. */
export const LEGACY_SITE_LOCALE_PREFERENCE_COOKIE = "drbulja_locale";
export const SITE_LOCALE_PREFERENCE_PARAM = "set_locale";
export const SITE_LOCALE_PREFERENCE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;

export function siteLocalePreferenceCookie(
	locale: SiteLocale,
	secure: boolean,
): string {
	return [
		`${SITE_LOCALE_PREFERENCE_COOKIE}=${locale}`,
		`Max-Age=${SITE_LOCALE_PREFERENCE_MAX_AGE_SECONDS}`,
		"Path=/",
		"HttpOnly",
		secure ? "Secure" : null,
		"SameSite=Lax",
	]
		.filter(Boolean)
		.join("; ");
}

/** Remove the legacy geo/manual cookie so an old country cannot remain sticky. */
export function expireLegacySiteLocalePreferenceCookie(secure: boolean): string {
	return [
		`${LEGACY_SITE_LOCALE_PREFERENCE_COOKIE}=`,
		"Max-Age=0",
		"Path=/",
		"HttpOnly",
		secure ? "Secure" : null,
		"SameSite=Lax",
	]
		.filter(Boolean)
		.join("; ");
}

/**
 * Compatibility exports cho code cũ trong quá trình chuyển đổi.
 * Code request-aware mới nên dùng `resolveSiteLocale(Astro.currentLocale)`.
 */
export const SITE_LANG = DEFAULT_SITE_LOCALE;

/** Múi giờ hiển thị chung của site. Worker chạy theo UTC. */
export const SITE_TIME_ZONE = "Asia/Ho_Chi_Minh";

export type DateStyle = "long" | "short";

const DATE_FORMATS: Record<DateStyle, Intl.DateTimeFormatOptions> = {
	long: { day: "numeric", month: "long", year: "numeric" },
	short: { day: "2-digit", month: "2-digit", year: "numeric" },
};

export function resolveSiteLocale(
	locale: string | null | undefined,
): SiteLocale {
	return isSiteLocale(locale) && SITE_LOCALES.includes(locale)
		? locale
		: DEFAULT_SITE_LOCALE;
}

export function getIntlLocale(locale: SiteLocale): string {
	return LOCALE_CONFIG[locale].intl;
}

export function getRssLanguage(locale: SiteLocale): string {
	return LOCALE_CONFIG[locale].rssLanguage;
}

/** Compatibility export cho RSS mặc định. */
export const RSS_LANGUAGE = getRssLanguage(DEFAULT_SITE_LOCALE);

/** Compatibility export cho Intl locale mặc định. */
export const SITE_LOCALE = getIntlLocale(DEFAULT_SITE_LOCALE);

/** Định dạng ngày theo locale request và múi giờ của site. */
export function formatDate(
	date: Date | null | undefined,
	style: DateStyle = "long",
	locale: SiteLocale = DEFAULT_SITE_LOCALE,
): string {
	if (!date) return "";

	return date.toLocaleDateString(getIntlLocale(locale), {
		...DATE_FORMATS[style],
		timeZone: SITE_TIME_ZONE,
	});
}

/** Tạo formatter giữ locale để truyền xuống adapter/presentation. */
export function createDateFormatter(
	locale: SiteLocale,
	style: DateStyle = "long",
) {
	return (date: Date | null | undefined) => formatDate(date, style, locale);
}
