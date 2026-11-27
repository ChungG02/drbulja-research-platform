interface PatentEntryData {
	excerpt?: string | null;
	content?: unknown;
}

export interface PatentMetadata {
	filed?: string;
	filedYear?: string;
	recordType?: "application" | "grant";
	publicationNumber?: string;
	patentNumber?: string;
}

interface PatentLocaleLabels {
	type: readonly string[];
	filed: readonly string[];
	filedEnd: readonly string[];
	application: readonly string[];
	grant: readonly string[];
	publicationNumber: readonly string[];
	patentNumber: readonly string[];
}

const PATENT_LABELS: Record<string, PatentLocaleLabels> = {
	en: {
		type: ["Type"],
		filed: ["Filed"],
		filedEnd: ["Publication Date", "Date of Patent"],
		application: ["Application"],
		grant: ["Grant"],
		publicationNumber: ["Publication number", "Patent Publication"],
		patentNumber: ["Patent number", "Patent Grant number"],
	},
	fr: {
		type: ["Type"],
		filed: ["Déposé le"],
		filedEnd: ["Date de publication", "Date de délivrance du brevet"],
		application: ["Demande"],
		grant: ["Brevet délivré"],
		publicationNumber: [
			"Numéro de publication du brevet",
			"Numéro de publication",
		],
		patentNumber: ["Numéro du brevet délivré", "Numéro de brevet"],
	},
	de: {
		type: ["Typ"],
		filed: ["Eingereicht"],
		filedEnd: ["Veröffentlichungsdatum", "Datum der Patenterteilung"],
		application: ["Anmeldung"],
		grant: ["Erteiltes Patent"],
		publicationNumber: ["Veröffentlichungsnummer"],
		patentNumber: ["Patentnummer"],
	},
	es: {
		type: ["Tipo"],
		filed: ["Presentada el"],
		filedEnd: ["Fecha de publicación", "Fecha de concesión"],
		application: ["Solicitud"],
		grant: ["Patente concedida"],
		publicationNumber: [
			"Número de publicación de patente",
			"Número de publicación",
		],
		patentNumber: ["Número de patente concedida", "Número de patente"],
	},
	ja: {
		type: ["種別"],
		filed: ["出願日"],
		filedEnd: ["公開日", "特許登録日"],
		application: ["出願"],
		grant: ["登録特許"],
		publicationNumber: ["公開番号"],
		patentNumber: ["特許番号"],
	},
	ko: {
		type: ["유형"],
		filed: ["출원일"],
		filedEnd: ["공개일", "특허 등록일"],
		application: ["출원"],
		grant: ["등록 특허"],
		publicationNumber: ["공개번호"],
		patentNumber: ["특허번호"],
	},
	zh: {
		type: ["类型"],
		filed: ["申请日期"],
		filedEnd: ["公布日期", "专利授权日期"],
		application: ["申请"],
		grant: ["授权专利"],
		publicationNumber: ["公布号"],
		patentNumber: ["专利号"],
	},
};

const escapeRegExp = (value: string) =>
	value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const alternatives = (values: readonly string[]) =>
	values.map(escapeRegExp).join("|");

const normalizedValue = (value: string | undefined) =>
	value?.normalize("NFKC").replace(/\s+/g, " ").trim();

const plainText = (blocks: unknown) =>
	Array.isArray(blocks)
		? blocks
				.flatMap((block) => {
					if (!block || typeof block !== "object" || !("children" in block)) {
						return [];
					}
					const children = (block as { children?: unknown }).children;
					return Array.isArray(children)
						? children.flatMap((child) =>
								child && typeof child === "object" && "text" in child
									? [String((child as { text?: unknown }).text ?? "")]
									: [],
							)
						: [];
				})
				.join(" ")
		: "";

const valueAfter = (
	source: string,
	labels: readonly string[],
	valuePattern = "[^\\s]+",
) =>
	normalizedValue(
		source.match(
			new RegExp(`(?:${alternatives(labels)})\\s*:\\s*(${valuePattern})`, "iu"),
		)?.[1],
	);

const valueBetween = (
	source: string,
	startLabels: readonly string[],
	endLabels: readonly string[],
) =>
	normalizedValue(
		source.match(
			new RegExp(
				`(?:${alternatives(startLabels)})\\s*:\\s*(.+?)\\s+(?=(?:${alternatives(endLabels)})\\s*:)`,
				"iu",
			),
		)?.[1],
	);

/**
 * Extract invariant patent metadata from a localized patent record.
 * Labels and date formatting are localized, while the returned record type and
 * year remain stable so archives group identical translation siblings together.
 */
export function parsePatentMetadata(
	entry: PatentEntryData,
	locale: string,
): PatentMetadata {
	const labels = PATENT_LABELS[locale] ?? PATENT_LABELS.en;
	const source = normalizedValue(
		`${entry.excerpt ?? ""} ${plainText(entry.content)}`,
	) ?? "";
	const filed = valueBetween(source, labels.filed, labels.filedEnd);
	const rawType = valueBetween(source, labels.type, labels.filed);
	const normalizedType = rawType?.toLocaleLowerCase(locale);
	const applicationTypes = labels.application.map((value) =>
		value.normalize("NFKC").toLocaleLowerCase(locale),
	);
	const grantTypes = labels.grant.map((value) =>
		value.normalize("NFKC").toLocaleLowerCase(locale),
	);

	return {
		filed,
		filedYear: filed?.match(/\b(?:19|20)\d{2}\b/u)?.[0],
		recordType: normalizedType
			? applicationTypes.includes(normalizedType)
				? "application"
				: grantTypes.includes(normalizedType)
					? "grant"
					: undefined
			: undefined,
		publicationNumber: valueAfter(
			source,
			labels.publicationNumber,
			"[A-Z0-9,.-]+",
		),
		patentNumber: valueAfter(
			source,
			labels.patentNumber,
			"[A-Z0-9,.-]+",
		),
	};
}
