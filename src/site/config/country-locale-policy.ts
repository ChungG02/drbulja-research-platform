/**
 * Country-to-locale policy for a visitor's first public-site navigation.
 *
 * Every ISO 3166-1 alpha-2 country is assigned explicitly to the most useful
 * language available on this seven-locale site. The policy is audited against
 * Unicode CLDR 49 territory language-population data. Languages are ranked by
 * functional population, then every language outside the website's seven
 * locales is skipped until the highest-ranked supported choice is found. A
 * supported central-official language or a supported population share of at
 * least 15% makes that ranking authoritative. Countries without a sufficiently
 * strong CLDR signal keep an explicit territory fallback instead of sharing a
 * runtime default, while the request layer may prefer a supported browser
 * language for those cases.
 *
 * `XK` is included as a commonly returned geolocation code even though it is
 * not an official ISO 3166-1 assignment. Unknown Cloudflare values are
 * deliberately not mapped.
 */

export const GEO_LOCALE_CLDR_RELEASE = "49";
export const GEO_LOCALE_CLDR_SOURCE =
	"https://raw.githubusercontent.com/unicode-org/cldr-json/49.0.0/cldr-json/cldr-core/supplemental/territoryInfo.json";

export const GEO_SITE_LOCALES = [
	"en",
	"fr",
	"de",
	"es",
	"ja",
	"ko",
	"zh",
] as const;

export type GeoSiteLocale = (typeof GEO_SITE_LOCALES)[number];

function countryCodes(value: string): readonly string[] {
	return Object.freeze(value.trim().split(/\s+/));
}

/** The complete ISO country inventory used to prove policy coverage. */
export const ISO_COUNTRY_CODES = countryCodes(`
	AF AX AL DZ AS AD AO AI AQ AG AR AM AW AU AT AZ
	BS BH BD BB BY BE BZ BJ BM BT BO BQ BA BW BV BR IO BN BG BF BI
	CV KH CM CA KY CF TD CL CN CX CC CO KM CG CD CK CR CI HR CU CW CY CZ
	DK DJ DM DO
	EC EG SV GQ ER EE SZ ET
	FK FO FJ FI FR GF PF TF
	GA GM GE DE GH GI GR GL GD GP GU GT GG GN GW GY
	HT HM VA HN HK HU
	IS IN ID IR IQ IE IM IL IT
	JM JP JE JO
	KZ KE KI KP KR KW KG
	LA LV LB LS LR LY LI LT LU
	MO MG MW MY MV ML MT MH MQ MR MU YT MX FM MD MC MN ME MS MA MZ MM
	NA NR NP NL NC NZ NI NE NG NU NF MK MP NO
	OM
	PK PW PS PA PG PY PE PH PN PL PT PR
	QA
	RE RO RU RW
	BL SH KN LC MF PM VC WS SM ST SA SN RS SC SL SG SX SK SI SB SO ZA GS SS ES LK SD SR SJ SE CH SY
	TW TJ TZ TH TL TG TK TO TT TN TR TM TC TV
	UG UA AE GB US UM UY UZ
	VU VE VN VG VI
	WF EH
	YE
	ZM ZW
`);

/**
 * CLDR 49 territories without a supported central-official language or a
 * supported functional-language estimate of at least 15%. For these places,
 * the visitor's supported browser language is more trustworthy than pretending
 * that the country data has a strong signal.
 */
export const GEO_LOCALE_CLDR_FALLBACK_COUNTRY_CODES = countryCodes(`
	AF AX AL AO AQ AM AW AZ BH BY BT BQ BV BR BN CV KH CW FO GE GL HM VA IS ID
	IR KW KG LA LY MR MD MN ME MZ MM NP MK NO OM PS QA RU SM SA RS SO LK SR SJ
	SY TJ TL TM UA UZ VN EH YE
`);

/** Additional territory statistics reviewed outside CLDR 49. */
export const GEO_LOCALE_CURATED_EVIDENCE_COUNTRY_CODES = countryCodes(
	"AW BQ CW EH",
);

const GEO_LOCALE_CLDR_FALLBACK_COUNTRY_SET = new Set(
	GEO_LOCALE_CLDR_FALLBACK_COUNTRY_CODES,
);
const GEO_LOCALE_CURATED_EVIDENCE_COUNTRY_SET = new Set(
	GEO_LOCALE_CURATED_EVIDENCE_COUNTRY_CODES,
);

/**
 * Product policy, not a runtime fallback chain. Each code occurs exactly once.
 * Countries whose own primary language is unavailable are assigned the most
 * prevalent supported international/secondary language for that country.
 */
export const COUNTRY_CODES_BY_LOCALE: Readonly<
	Record<GeoSiteLocale, readonly string[]>
> = Object.freeze({
	en: countryCodes(`
		AF AX AL AS AO AI AQ AG AM AU AZ BS BH BD BB BY BE BZ BM BT BA BW BV BR
		IO BN BG CV KH CA KY CX CC CK HR CY CZ DK DM EG ER EE SZ ET FK FO FJ
		FI GM GE GH GI GR GL GD GU GG GY HM VA HU IS IN ID IR IQ IE IM IL
		IT JM JE JO KZ KE KI KW KG LA LV LB LS LR LY LT MW MY MV MT MH FM
		MD MN ME MS MZ MM NA NR NP NL NZ NG NU NF MK MP NO OM PK PW PS PG PH
		PN PL PT QA RO RU RW SH KN LC VC WS SM SA RS SL SG SX SK SI SB SO
		ZA GS SS LK SD SR SJ SE SY TJ TZ TH TL TK TO TT TR TM TC TV UG UA AE
		GB US UM UZ VU VN VG VI YE ZM ZW XK
	`),
	fr: countryCodes(`
		DZ BJ BF BI CM CF TD KM CG CD CI DJ FR GF PF TF GA GP GN GW HT LU
		MG ML MQ MR MU YT MC MA NC NE RE BL MF PM ST SN SC TG TN WF
	`),
	de: countryCodes("AT DE LI CH"),
	es: countryCodes(`
		AD AR AW BO BQ CL CO CR CU CW DO EC SV GQ GT HN MX NI PA PY PE PR ES
		UY VE EH
	`),
	ja: countryCodes("JP"),
	ko: countryCodes("KP KR"),
	zh: countryCodes("CN HK MO TW"),
});

function buildCountryLocalePolicy(): Readonly<Record<string, GeoSiteLocale>> {
	const policy: Record<string, GeoSiteLocale> = {};

	for (const locale of GEO_SITE_LOCALES) {
		for (const code of COUNTRY_CODES_BY_LOCALE[locale]) {
			if (!/^[A-Z]{2}$/.test(code)) {
				throw new Error(`Invalid country code in geo-locale policy: ${code}`);
			}
			if (policy[code]) {
				throw new Error(
					`Country code ${code} is assigned to both ${policy[code]} and ${locale}`,
				);
			}
			policy[code] = locale;
		}
	}

	const missing = ISO_COUNTRY_CODES.filter((code) => !policy[code]);
	if (missing.length > 0) {
		throw new Error(
			`Country codes missing from geo-locale policy: ${missing.join(", ")}`,
		);
	}

	const unexpected = Object.keys(policy).filter(
		(code) => code !== "XK" && !ISO_COUNTRY_CODES.includes(code),
	);
	if (unexpected.length > 0) {
		throw new Error(
			`Unexpected country codes in geo-locale policy: ${unexpected.join(", ")}`,
		);
	}

	return Object.freeze(policy);
}

export const COUNTRY_LOCALE_POLICY = buildCountryLocalePolicy();

export function geoLocaleForCountry(
	countryCode: string | null | undefined,
): GeoSiteLocale | null {
	if (!countryCode) return null;
	const normalized = countryCode.trim().toUpperCase();
	return COUNTRY_LOCALE_POLICY[normalized] ?? null;
}

export function hasStrongGeoLocaleEvidence(
	countryCode: string | null | undefined,
): boolean {
	if (!countryCode) return false;
	const normalized = countryCode.trim().toUpperCase();
	if (!COUNTRY_LOCALE_POLICY[normalized]) return false;

	return (
		!GEO_LOCALE_CLDR_FALLBACK_COUNTRY_SET.has(normalized) ||
		GEO_LOCALE_CURATED_EVIDENCE_COUNTRY_SET.has(normalized)
	);
}

/**
 * Resolve a visitor locale without treating incomplete country data as fact.
 * Strong country evidence wins; browser preference only assists territories
 * where CLDR has no sufficiently reliable supported-language signal.
 */
export function geoLocaleForVisitor(
	countryCode: string | null | undefined,
	browserLocale: string | null = null,
): GeoSiteLocale | null {
	const supportedBrowserLocale = GEO_SITE_LOCALES.includes(
		browserLocale as GeoSiteLocale,
	)
		? (browserLocale as GeoSiteLocale)
		: null;
	const countryLocale = geoLocaleForCountry(countryCode);
	if (!countryLocale) return supportedBrowserLocale;
	if (hasStrongGeoLocaleEvidence(countryCode)) return countryLocale;
	return supportedBrowserLocale ?? countryLocale;
}
