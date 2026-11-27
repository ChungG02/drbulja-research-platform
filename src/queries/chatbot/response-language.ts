/**
 * Lightweight language detection for deterministic chatbot responses.
 *
 * Retrieval remains strict to the active content locale. This detector is
 * only used to choose the language of generated/fallback answers.
 */

import type { ChatbotLocale } from "./structured-query.ts";

export const CHATBOT_RESPONSE_LANGUAGES = [
  "vi",
  "en",
  "fr",
  "de",
  "es",
  "ja",
  "ko",
  "zh",
] as const;

export type ChatbotResponseLanguage =
  (typeof CHATBOT_RESPONSE_LANGUAGES)[number];

const LANGUAGE_TOKENS: Record<
  Extract<ChatbotResponseLanguage, "vi" | "en" | "fr" | "de" | "es">,
  readonly string[]
> = {
  vi: [
    "ai", "bao", "ban", "bai", "cho", "co", "dich", "duoc", "giai",
    "gi", "hay", "khong", "la", "mot", "nhieu", "pham", "san", "so",
    "thich", "toi", "trang", "ve", "viet",
  ],
  en: [
    "an", "are", "can", "content", "does", "explain", "how", "is",
    "many", "please", "product", "published", "research", "service", "the",
    "what", "which", "who", "why",
  ],
  fr: [
    "articles", "combien", "comment", "contenu", "est", "les", "pourquoi",
    "produit", "publie", "quel", "quelle", "qui", "recherche", "service",
    "sont", "une",
  ],
  de: [
    "anzahl", "bitte", "das", "der", "die", "dienstleistung", "ein",
    "eine", "erklare", "forschung", "ist", "produkt", "sind", "veroffentlicht",
    "viele", "was", "welche", "wer", "wie", "warum",
  ],
  es: [
    "como", "contenido", "cual", "cuanto", "cuantos", "esta", "hay",
    "investigacion", "los", "por", "producto", "publicado", "que", "quien",
    "servicio", "son", "una",
  ],
};

function foldLatinQuestion(value: string): string[] {
  return value
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLocaleLowerCase("en")
    .match(/\p{L}+/gu) ?? [];
}

export function isChatbotResponseLanguage(
  value: unknown,
): value is ChatbotResponseLanguage {
  return (
    typeof value === "string" &&
    (CHATBOT_RESPONSE_LANGUAGES as readonly string[]).includes(value)
  );
}

export function detectQuestionLanguage(
  question: string,
  fallback: ChatbotLocale = "en",
): ChatbotResponseLanguage {
  const normalized = question.normalize("NFC");

  // Script detection is deterministic and takes precedence over Latin hints.
  if (/\p{Script=Hiragana}|\p{Script=Katakana}/u.test(normalized)) return "ja";
  if (/\p{Script=Hangul}/u.test(normalized)) return "ko";
  if (/\p{Script=Han}/u.test(normalized)) return "zh";

  const words = new Set(foldLatinQuestion(normalized));
  const scores = new Map<ChatbotResponseLanguage, number>([
    ["vi", 0],
    ["en", 0],
    ["fr", 0],
    ["de", 0],
    ["es", 0],
  ]);

  for (const [language, tokens] of Object.entries(LANGUAGE_TOKENS) as Array<
    [keyof typeof LANGUAGE_TOKENS, readonly string[]]
  >) {
    const score = tokens.reduce(
      (total, token) => total + (words.has(token) ? 1 : 0),
      0,
    );
    scores.set(language, score);
  }

  // Distinctive orthography is a strong signal, but not enough to override a
  // clearly different sentence such as an English question about “Müller”.
  if (/[ăâđêôơưảãạấầẩẫậắằẳẵặẻẽẹếềểễệỉĩịỏõọốồổỗộớờởỡợủũụứừửữựỷỹỵ]/iu.test(normalized)) {
    scores.set("vi", (scores.get("vi") ?? 0) + 2);
  }
  if (/[äöüß]/iu.test(normalized)) {
    scores.set("de", (scores.get("de") ?? 0) + 2);
  }
  if (/[œæç]|\b(?:qu|j|l|d)[’']/iu.test(normalized)) {
    scores.set("fr", (scores.get("fr") ?? 0) + 2);
  }
  if (/[¿¡ñ]/iu.test(normalized)) {
    scores.set("es", (scores.get("es") ?? 0) + 2);
  }

  const candidates = [...scores.entries()].sort((left, right) => {
    if (right[1] !== left[1]) return right[1] - left[1];
    if (left[0] === fallback) return -1;
    if (right[0] === fallback) return 1;
    return 0;
  });

  const best = candidates[0];
  return best && best[1] >= 2 ? best[0] : fallback;
}
