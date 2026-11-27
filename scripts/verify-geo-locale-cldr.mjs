import assert from "node:assert/strict";

import {
	COUNTRY_LOCALE_POLICY,
	GEO_LOCALE_CLDR_FALLBACK_COUNTRY_CODES,
	GEO_LOCALE_CLDR_RELEASE,
	GEO_LOCALE_CLDR_SOURCE,
	GEO_SITE_LOCALES,
	ISO_COUNTRY_CODES,
} from "../src/site/config/country-locale-policy.ts";

const MIN_FUNCTIONAL_POPULATION_PERCENT = 15;
const CENTRAL_OFFICIAL_STATUSES = new Set(["official", "de_facto_official"]);

const response = await fetch(GEO_LOCALE_CLDR_SOURCE, {
	headers: { accept: "application/json" },
});
assert.equal(
	response.ok,
	true,
	`Unable to load Unicode CLDR ${GEO_LOCALE_CLDR_RELEASE}: ${response.status}`,
);

const payload = await response.json();
const territoryInfo = payload?.supplemental?.territoryInfo;
assert.ok(territoryInfo, "CLDR payload is missing supplemental.territoryInfo");

let officialContextEvidence = 0;
let populationEvidence = 0;
let explicitFallback = 0;
const observedFallbackCountries = [];

for (const country of ISO_COUNTRY_CODES) {
	const languagePopulation = territoryInfo[country]?.languagePopulation ?? {};
	const scores = new Map();
	const centrallyOfficial = new Set();

	for (const [languageTag, details] of Object.entries(languagePopulation)) {
		const language = languageTag.split("_")[0];
		if (!GEO_SITE_LOCALES.includes(language)) continue;

		const score = Number(details?._populationPercent ?? 0);
		scores.set(language, Math.max(scores.get(language) ?? 0, score));
		if (CENTRAL_OFFICIAL_STATUSES.has(details?._officialStatus)) {
			centrallyOfficial.add(language);
		}
	}

	const ranked = [...scores].sort(
		([languageA, scoreA], [languageB, scoreB]) =>
			scoreB - scoreA ||
			GEO_SITE_LOCALES.indexOf(languageA) -
				GEO_SITE_LOCALES.indexOf(languageB),
	);
	const hasSupportedCentralOfficialLanguage = ranked.some(([language]) =>
		centrallyOfficial.has(language),
	);
	const evidence =
		ranked[0] &&
		(ranked[0][1] >= MIN_FUNCTIONAL_POPULATION_PERCENT ||
			hasSupportedCentralOfficialLanguage)
			? ranked[0]
			: undefined;

	if (!evidence) {
		explicitFallback += 1;
		observedFallbackCountries.push(country);
		continue;
	}

	if (hasSupportedCentralOfficialLanguage) officialContextEvidence += 1;
	else populationEvidence += 1;

	assert.equal(
		COUNTRY_LOCALE_POLICY[country],
		evidence[0],
		`${country} must use CLDR-backed locale ${evidence[0]} (${evidence[1]}%)`,
	);
}

assert.deepEqual(
	observedFallbackCountries.toSorted(),
	[...GEO_LOCALE_CLDR_FALLBACK_COUNTRY_CODES].toSorted(),
	"Pinned CLDR fallback inventory must match the release data",
);

console.log(
	`CLDR ${GEO_LOCALE_CLDR_RELEASE} geo-locale audit PASS ` +
		`(${officialContextEvidence} official-context, ${populationEvidence} functional-population, ` +
		`${explicitFallback} explicit fallback territories)`,
);
