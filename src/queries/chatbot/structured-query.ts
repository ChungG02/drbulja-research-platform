/**
 * Exact, allowlisted chatbot queries over published EmDash content.
 * Aggregate questions must not be answered from a top-K retrieval sample.
 */

import {
  CONTENT_COLLECTIONS,
  sourceTable,
  type ChatCollection,
} from "./extract-content.ts";
import type {
  ChatbotResponseLanguage,
} from "./response-language.ts";

export const CHATBOT_LOCALES = [
  "en",
  "fr",
  "de",
  "es",
  "ja",
  "ko",
  "zh",
] as const;

export type ChatbotLocale =
  (typeof CHATBOT_LOCALES)[number];

const COUNT_MARKER =
  /(?:\b(?:how many|number of|count(?: of)?|total(?: number of)?|combien|nombre de|total|wie viele|anzahl|gesamtzahl|cu[aá]nt[oa]s?|n[uú]mero de|bao nhieu|so luong|dem|tong so)\b|いくつ|何件|何個|件数|合計|몇\s*개|몇\s*건|개수|총\s*수|多少|几(?:篇|个|项)|數量|数量|總數|总数)/u;

const ALL_CONTENT_MARKER =
  /(?:\b(?:all (?:published )?(?:content|items|entries)|content items?|published content|cms entries|tous les contenus?|contenu publi[eé]|alle (?:veröffentlichten )?inhalte|veröffentlichte inhalte|todo el contenido|contenidos publicados|noi dung|tat ca noi dung)\b|すべての(?:公開)?コンテンツ|全(?:公開)?コンテンツ|모든\s*(?:게시된\s*)?콘텐츠|전체\s*콘텐츠|所有(?:已发布|已發佈)?内容|全部内容)/u;

const COLLECTION_MARKERS: ReadonlyArray<{
  collection: ChatCollection;
  pattern: RegExp;
}> = [
  {
    collection: "pages",
    pattern:
      /(?:\b(?:pages?|web pages?|trang|trang web|pages? web|seiten?|webseiten?|p[aá]ginas?)\b|ページ|페이지|页面|頁面)/u,
  },
  {
    collection: "posts",
    pattern:
      /(?:\b(?:posts?|blog posts?|articles?|publications?|bai viet|bai dang|beitr[aä]ge?|artikel|art[ií]culos?|publicaciones?)\b|記事|投稿|게시글|文章|帖子)/u,
  },
  {
    collection: "products",
    pattern:
      /(?:\b(?:products?|san pham|produits?|produkte?|productos?)\b|製品|商品|제품|产品|產品)/u,
  },
  {
    collection: "services",
    pattern:
      /(?:\b(?:services?|dich vu|dienstleistungen?|servicios?)\b|サービス|서비스|服务|服務)/u,
  },
];

const LOCALE_FORMAT: Record<ChatbotResponseLanguage, string> = {
  vi: "vi-VN",
  en: "en-US",
  fr: "fr-FR",
  de: "de-DE",
  es: "es-ES",
  ja: "ja-JP",
  ko: "ko-KR",
  zh: "zh-CN",
};

const LABELS: Record<
  ChatbotResponseLanguage,
  Record<ChatCollection, { singular: string; plural: string }>
> = {
  vi: {
    pages: { singular: "trang", plural: "trang" },
    posts: { singular: "bài viết", plural: "bài viết" },
    products: { singular: "sản phẩm", plural: "sản phẩm" },
    services: { singular: "dịch vụ", plural: "dịch vụ" },
  },
  en: {
    pages: { singular: "page", plural: "pages" },
    posts: { singular: "post", plural: "posts" },
    products: { singular: "product", plural: "products" },
    services: { singular: "service", plural: "services" },
  },
  fr: {
    pages: { singular: "page", plural: "pages" },
    posts: { singular: "article", plural: "articles" },
    products: { singular: "produit", plural: "produits" },
    services: { singular: "service", plural: "services" },
  },
  de: {
    pages: { singular: "Seite", plural: "Seiten" },
    posts: { singular: "Beitrag", plural: "Beiträge" },
    products: { singular: "Produkt", plural: "Produkte" },
    services: { singular: "Dienstleistung", plural: "Dienstleistungen" },
  },
  es: {
    pages: { singular: "página", plural: "páginas" },
    posts: { singular: "artículo", plural: "artículos" },
    products: { singular: "producto", plural: "productos" },
    services: { singular: "servicio", plural: "servicios" },
  },
  ja: {
    pages: { singular: "ページ", plural: "ページ" },
    posts: { singular: "記事", plural: "記事" },
    products: { singular: "製品", plural: "製品" },
    services: { singular: "サービス", plural: "サービス" },
  },
  ko: {
    pages: { singular: "페이지", plural: "페이지" },
    posts: { singular: "게시글", plural: "게시글" },
    products: { singular: "제품", plural: "제품" },
    services: { singular: "서비스", plural: "서비스" },
  },
  zh: {
    pages: { singular: "个页面", plural: "个页面" },
    posts: { singular: "篇文章", plural: "篇文章" },
    products: { singular: "个产品", plural: "个产品" },
    services: { singular: "项服务", plural: "项服务" },
  },
};

export interface PublishedCountIntent {
  kind: "published-count";
  collections: ChatCollection[];
  responseLanguage: ChatbotResponseLanguage;
  includesAllCollections: boolean;
}

export interface PublishedCollectionCount {
  collection: ChatCollection;
  count: number;
}

export interface PublishedCountAnswer {
  kind: "published-count";
  answer: string;
  counts: PublishedCollectionCount[];
  total: number;
  locale: ChatbotLocale;
  responseLanguage: ChatbotResponseLanguage;
}

interface CountRow {
  collection: string;
  count: number;
}

function foldQuestion(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLocaleLowerCase("en")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function isChatbotLocale(
  value: unknown,
): value is ChatbotLocale {
  return (
    typeof value === "string" &&
    (CHATBOT_LOCALES as readonly string[]).includes(value)
  );
}

export function detectPublishedCountQuestion(
  question: string,
  responseLanguage: ChatbotResponseLanguage = "en",
): PublishedCountIntent | null {
  const folded = foldQuestion(question);

  if (!folded || !COUNT_MARKER.test(folded)) return null;

  const includesAllCollections =
    ALL_CONTENT_MARKER.test(folded);

  const collections = includesAllCollections
    ? [...CONTENT_COLLECTIONS]
    : COLLECTION_MARKERS
        .filter(({ pattern }) => pattern.test(folded))
        .map(({ collection }) => collection);

  if (collections.length === 0) return null;

  return {
    kind: "published-count",
    collections,
    responseLanguage,
    includesAllCollections,
  };
}

function formatCount(
  value: PublishedCollectionCount,
  locale: ChatbotResponseLanguage,
): string {
  const label = LABELS[locale][value.collection];
  const noun = value.count === 1 ? label.singular : label.plural;
  const number = value.count.toLocaleString(LOCALE_FORMAT[locale]);

  return locale === "zh" ? `${number}${noun}` : `${number} ${noun}`;
}

function joinList(
  parts: string[],
  locale: ChatbotResponseLanguage,
): string {
  if (parts.length <= 1) return parts[0] ?? "";

  return new Intl.ListFormat(LOCALE_FORMAT[locale], {
    style: "long",
    type: "conjunction",
  }).format(parts);
}

export function formatPublishedCountAnswer(
  intent: PublishedCountIntent,
  counts: PublishedCollectionCount[],
  contentLocale: ChatbotLocale = "en",
): PublishedCountAnswer {
  const responseLanguage = intent.responseLanguage;
  const total = counts.reduce((sum, value) => sum + value.count, 0);
  const details = joinList(
    counts.map((value) => formatCount(value, responseLanguage)),
    responseLanguage,
  );
  const formattedTotal = total.toLocaleString(
    LOCALE_FORMAT[responseLanguage],
  );

  const contentLanguageNames: Record<
    ChatbotResponseLanguage,
    Record<ChatbotLocale, string>
  > = {
    vi: {
      en: "tiếng Anh", fr: "tiếng Pháp", de: "tiếng Đức",
      es: "tiếng Tây Ban Nha", ja: "tiếng Nhật", ko: "tiếng Hàn",
      zh: "tiếng Trung giản thể",
    },
    en: {
      en: "English", fr: "French", de: "German", es: "Spanish",
      ja: "Japanese", ko: "Korean", zh: "Simplified Chinese",
    },
    fr: {
      en: "anglais", fr: "français", de: "allemand", es: "espagnol",
      ja: "japonais", ko: "coréen", zh: "chinois simplifié",
    },
    de: {
      en: "Englisch", fr: "Französisch", de: "Deutsch", es: "Spanisch",
      ja: "Japanisch", ko: "Koreanisch", zh: "vereinfachtes Chinesisch",
    },
    es: {
      en: "inglés", fr: "francés", de: "alemán", es: "español",
      ja: "japonés", ko: "coreano", zh: "chino simplificado",
    },
    ja: {
      en: "英語", fr: "フランス語", de: "ドイツ語", es: "スペイン語",
      ja: "日本語", ko: "韓国語", zh: "簡体字中国語",
    },
    ko: {
      en: "영어", fr: "프랑스어", de: "독일어", es: "스페인어",
      ja: "일본어", ko: "한국어", zh: "중국어 간체",
    },
    zh: {
      en: "英文", fr: "法文", de: "德文", es: "西班牙文",
      ja: "日文", ko: "韩文", zh: "简体中文",
    },
  };
  const contentLanguage =
    contentLanguageNames[responseLanguage][contentLocale];

  const single: Record<ChatbotResponseLanguage, string> = {
    vi: `Website hiện có ${details} được xuất bản trong phiên bản nội dung ${contentLanguage}.`,
    en: `The website currently has ${details} published in the ${contentLanguage} content version.`,
    fr: `Le site compte actuellement ${details} publiés dans la version de contenu en ${contentLanguage}.`,
    de: `Die Website enthält derzeit ${details} in der Inhaltsversion „${contentLanguage}“.`,
    es: `El sitio web tiene actualmente ${details} publicados en la versión de contenido en ${contentLanguage}.`,
    ja: `現在、ウェブサイトでは${contentLanguage}版の${details}を公開しています。`,
    ko: `현재 웹사이트의 ${contentLanguage} 콘텐츠 버전에는 ${details}이(가) 게시되어 있습니다.`,
    zh: `网站目前在${contentLanguage}内容版本中发布了${details}。`,
  };

  const multiple: Record<ChatbotResponseLanguage, string> = {
    vi: `Website hiện có ${details}, tổng cộng ${formattedTotal} mục đã xuất bản trong phiên bản nội dung ${contentLanguage}.`,
    en: `The website currently has ${details}, for a total of ${formattedTotal} published items in the ${contentLanguage} content version.`,
    fr: `Le site compte actuellement ${details}, soit ${formattedTotal} éléments publiés dans la version de contenu en ${contentLanguage}.`,
    de: `Die Website enthält derzeit ${details}, insgesamt ${formattedTotal} veröffentlichte Einträge in der Inhaltsversion „${contentLanguage}“.`,
    es: `El sitio web tiene actualmente ${details}, con un total de ${formattedTotal} elementos publicados en la versión de contenido en ${contentLanguage}.`,
    ja: `現在、ウェブサイトでは${contentLanguage}版の${details}、合計${formattedTotal}件を公開しています。`,
    ko: `현재 웹사이트의 ${contentLanguage} 콘텐츠 버전에는 ${details}, 총 ${formattedTotal}개 항목이 게시되어 있습니다.`,
    zh: `网站目前在${contentLanguage}内容版本中发布了${details}，共${formattedTotal}项。`,
  };

  return {
    kind: intent.kind,
    answer:
      counts.length === 1
        ? single[responseLanguage]
        : multiple[responseLanguage],
    counts,
    total,
    locale: contentLocale,
    responseLanguage,
  };
}

export async function answerPublishedCountQuestion(
  db: D1Database,
  question: string,
  contentLocale: ChatbotLocale = "en",
  responseLanguage: ChatbotResponseLanguage = contentLocale,
): Promise<PublishedCountAnswer | null> {
  const intent = detectPublishedCountQuestion(
    question,
    responseLanguage,
  );

  if (!intent) return null;

  const statements = intent.collections.map((collection) => {
    const table = sourceTable(collection);

    return `
      SELECT
        '${collection}' AS collection,
        COUNT(DISTINCT e.id) AS count
      FROM ${table} e
      INNER JOIN revisions r
        ON r.id = e.live_revision_id
        AND r.entry_id = e.id
        AND r.collection = ?
      WHERE e.status = 'published'
        AND e.deleted_at IS NULL
        AND e.locale = ?
        AND e.live_revision_id IS NOT NULL
    `;
  });

  const bindings = intent.collections.flatMap(
    (collection) => [collection, contentLocale],
  );

  const result = await db
    .prepare(statements.join(" UNION ALL "))
    .bind(...bindings)
    .all<CountRow>();

  const rows = new Map(
    (result.results ?? []).map((row) => [row.collection, Number(row.count)]),
  );

  const counts = intent.collections.map((collection) => {
    const count = rows.get(collection);

    if (
      count === undefined ||
      !Number.isSafeInteger(count) ||
      count < 0
    ) {
      throw new Error(`Invalid published count for ${collection}`);
    }

    return { collection, count };
  });

  return formatPublishedCountAnswer(intent, counts, contentLocale);
}
