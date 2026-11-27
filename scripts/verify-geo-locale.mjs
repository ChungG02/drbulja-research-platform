import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
	COUNTRY_CODES_BY_LOCALE,
	COUNTRY_LOCALE_POLICY,
	GEO_LOCALE_CLDR_FALLBACK_COUNTRY_CODES,
	GEO_LOCALE_CLDR_RELEASE,
	GEO_LOCALE_CLDR_SOURCE,
	GEO_LOCALE_CURATED_EVIDENCE_COUNTRY_CODES,
	GEO_SITE_LOCALES,
	ISO_COUNTRY_CODES,
	geoLocaleForCountry,
	geoLocaleForVisitor,
	hasStrongGeoLocaleEvidence,
} from "../src/site/config/country-locale-policy.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const workerSource = readFileSync(path.join(root, "src/worker.ts"), "utf8");
const localeSource = readFileSync(
	path.join(root, "src/site/config/locale.ts"),
	"utf8",
);
const wranglerSource = readFileSync(path.join(root, "wrangler.jsonc"), "utf8");

assert.equal(
	existsSync(path.join(root, "src/pages/api/geo-locale-test.ts")),
	false,
	"The temporary browser geo-test endpoint must stay removed",
);
assert.doesNotMatch(
	`${workerSource}\n${localeSource}\n${wranglerSource}`,
	/GEO_LOCALE_TEST|SITE_GEO_TEST|test-country/,
	"Temporary geo-test bindings and query overrides must stay removed",
);

assert.match(
	localeSource,
	/SITE_LOCALE_PREFERENCE_COOKIE = "drbulja_manual_locale"/,
	"Manual locale preferences need a cookie distinct from legacy geo state",
);
assert.match(
	workerSource,
	/expireLegacySiteLocalePreferenceCookie/,
	"Worker redirects must retire the old mixed geo/manual cookie",
);
assert.doesNotMatch(
	workerSource,
	/return localeRedirect\(incoming, preferredLocale\)/,
	"Automatic country routing must not persist a manual locale cookie",
);

assert.equal(GEO_LOCALE_CLDR_RELEASE, "49", "Geo policy must pin a CLDR release");
assert.match(
	GEO_LOCALE_CLDR_SOURCE,
	/unicode-org\/cldr-json\/49\.0\.0\//,
	"Geo policy must identify its reproducible CLDR source",
);
assert.deepEqual(
	GEO_SITE_LOCALES,
	["en", "fr", "de", "es", "ja", "ko", "zh"],
	"Geo routing must stay locked to the website's seven enabled locales",
);

assert.equal(
	ISO_COUNTRY_CODES.length,
	249,
	"The ISO 3166-1 alpha-2 inventory must contain 249 countries/territories",
);
assert.equal(
	new Set(ISO_COUNTRY_CODES).size,
	ISO_COUNTRY_CODES.length,
	"The ISO country inventory must not contain duplicates",
);

const assignedCodes = GEO_SITE_LOCALES.flatMap((locale) =>
	COUNTRY_CODES_BY_LOCALE[locale].map((code) => ({ code, locale })),
);
assert.equal(
	new Set(assignedCodes.map(({ code }) => code)).size,
	assignedCodes.length,
	"Every country code must be assigned exactly once",
);
assert.equal(
	Object.keys(COUNTRY_LOCALE_POLICY).length,
	250,
	"The policy must cover all 249 ISO codes plus XK",
);
assert.deepEqual(
	[...new Set(Object.values(COUNTRY_LOCALE_POLICY))].toSorted(),
	[...GEO_SITE_LOCALES].toSorted(),
	"Every country assignment must resolve to one of the seven website locales",
);
assert.equal(
	GEO_LOCALE_CLDR_FALLBACK_COUNTRY_CODES.length,
	59,
	"CLDR fallback inventory must remain release-pinned and reviewable",
);
assert.equal(
	new Set(GEO_LOCALE_CLDR_FALLBACK_COUNTRY_CODES).size,
	GEO_LOCALE_CLDR_FALLBACK_COUNTRY_CODES.length,
	"CLDR fallback inventory must not contain duplicates",
);
for (const code of GEO_LOCALE_CLDR_FALLBACK_COUNTRY_CODES) {
	assert.ok(ISO_COUNTRY_CODES.includes(code), `${code} must be an ISO country code`);
}
for (const code of GEO_LOCALE_CURATED_EVIDENCE_COUNTRY_CODES) {
	assert.ok(
		GEO_LOCALE_CLDR_FALLBACK_COUNTRY_CODES.includes(code),
		`${code} must refine a CLDR fallback territory`,
	);
}

for (const code of ISO_COUNTRY_CODES) {
	assert.ok(
		geoLocaleForCountry(code),
		`ISO country ${code} must have an explicit locale assignment`,
	);
}

const representativeCases = {
	VN: "en",
	MX: "es",
	AT: "de",
	CA: "en",
	BE: "en",
	SN: "fr",
	ML: "fr",
	ST: "fr",
	JP: "ja",
	KR: "ko",
	CN: "zh",
	XK: "en",
};

for (const [country, expectedLocale] of Object.entries(representativeCases)) {
	assert.equal(
		geoLocaleForCountry(country),
		expectedLocale,
		`${country} must resolve to ${expectedLocale}`,
	);
}

assert.equal(geoLocaleForCountry("vn"), "en", "Country lookup is case-insensitive");
assert.equal(geoLocaleForCountry("XX"), null, "Unknown country must not guess a locale");
assert.equal(geoLocaleForCountry("T1"), null, "Tor/anonymous traffic must not guess a locale");
assert.equal(geoLocaleForCountry(null), null, "Missing geolocation must not guess a locale");
assert.equal(hasStrongGeoLocaleEvidence("AT"), true, "Austria has strong CLDR evidence");
assert.equal(hasStrongGeoLocaleEvidence("CA"), true, "Canada has strong CLDR evidence");
assert.equal(hasStrongGeoLocaleEvidence("VN"), false, "Vietnam needs browser-assisted fallback");
assert.equal(hasStrongGeoLocaleEvidence("BQ"), true, "Bonaire has curated census evidence");
assert.equal(
	geoLocaleForVisitor("CA", "fr"),
	"en",
	"Strong Canadian population evidence wins over browser fallback",
);
assert.equal(
	geoLocaleForVisitor("AT", "es"),
	"de",
	"Strong Austrian population evidence wins over browser fallback",
);
assert.equal(
	geoLocaleForVisitor("AO", "fr"),
	"fr",
	"Incomplete territory evidence should honor a supported browser locale",
);
assert.equal(
	geoLocaleForVisitor("VN", "vi"),
	"en",
	"A browser-only legacy locale must not escape the active seven-language policy",
);
assert.equal(
	geoLocaleForVisitor("AO"),
	"en",
	"An explicit territory fallback remains when the browser offers no supported locale",
);
assert.equal(
	geoLocaleForVisitor("BQ", "en"),
	"es",
	"Curated Bonaire census evidence wins over browser fallback",
);
assert.equal(
	geoLocaleForVisitor("XX", "ja"),
	"ja",
	"Unknown geolocation may still honor an explicit supported browser locale",
);

const africaRegressionCases = {
	DZ: "fr",
	AO: "en",
	BJ: "fr",
	BW: "en",
	CM: "fr",
	CV: "en",
	CD: "fr",
	GQ: "es",
	GH: "en",
	KE: "en",
	MG: "fr",
	ML: "fr",
	MZ: "en",
	NG: "en",
	RW: "en",
	SN: "fr",
	ST: "fr",
	ZA: "en",
	EH: "es",
	ZW: "en",
};

for (const [country, expectedLocale] of Object.entries(africaRegressionCases)) {
	assert.equal(
		geoLocaleForCountry(country),
		expectedLocale,
		`African territory ${country} must resolve to ${expectedLocale}`,
	);
}

console.log(
	`Geo-locale policy PASS (${ISO_COUNTRY_CODES.length} ISO codes + XK, ${GEO_SITE_LOCALES.length} locales, ${Object.keys(africaRegressionCases).length} Africa regressions)`,
);
