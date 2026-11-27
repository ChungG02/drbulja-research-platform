
/**
 * DrBulja — protected hybrid retrieval API.
 *
 * POST /api/internal/chatbot/search
 *
 * Flow:
 * Question -> Gemini Embedding
 * -> Vectorize + D1 FTS5 -> RRF
 * -> D1 published revision check.
 *
 * No answer generation and no database writes.
 */

import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";

import {
  createGeminiEmbedding,
  GEMINI_EMBEDDING_MODEL,
  GeminiEmbeddingError,
  queryEmbeddingInput,
  requireSyncAuth,
  searchHybridChunks,
  type ChatbotBindings,
} from "@queries/chatbot";
import {
  isSiteLocale,
  SITE_LOCALES,
  type SiteLocale,
} from "@site/config/locale";

export const prerender = false;

const MAX_BODY_BYTES = 4096;
const MAX_QUESTION_LENGTH = 1000;

type JsonBody = Record<string, unknown>;

/**
 * JSON response with no caching.
 */
function json(
  value: unknown,
  status = 200,
): Response {
  return Response.json(value, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Vary": "Authorization",
    },
  });
}

/**
 * Read JSON with a real byte limit.
 *
 * Do not trust Content-Length alone.
 */
async function readJson(
  request: Request,
): Promise<JsonBody> {
  const contentType =
    request.headers.get("content-type") ?? "";

  if (
    !/^application\/json(?:\s*;|\s*$)/i.test(
      contentType,
    )
  ) {
    throw new Error(
      "Content-Type must be application/json",
    );
  }

  const reader = request.body?.getReader();

  if (!reader) {
    throw new Error("JSON body is required");
  }

  let bytes = 0;
  const chunks: Uint8Array[] = [];

  try {
    while (true) {
      const { value, done } = await reader.read();

      if (done) break;

      bytes += value.byteLength;

      if (bytes > MAX_BODY_BYTES) {
        await reader.cancel();

        throw new Error(
          "JSON body exceeds 4096 bytes",
        );
      }

      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const buffer = new Uint8Array(bytes);
  let offset = 0;

  for (const chunk of chunks) {
    buffer.set(chunk, offset);
    offset += chunk.byteLength;
  }

  let parsed: unknown;

  try {
    const text = new TextDecoder(
      "utf-8",
      { fatal: true },
    ).decode(buffer);

    parsed = JSON.parse(text);
  } catch {
    throw new Error("Invalid JSON body");
  }

  if (
    !parsed ||
    typeof parsed !== "object" ||
    Array.isArray(parsed)
  ) {
    throw new Error(
      "JSON body must be an object",
    );
  }

  return parsed as JsonBody;
}

/**
 * Validate optional integer parameters.
 */
function readInteger(
  body: JsonBody,
  key: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const value = body[key];

  if (value === undefined) {
    return fallback;
  }

  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < min ||
    value > max
  ) {
    throw new Error(
      `${key} must be an integer between ${min} and ${max}`,
    );
  }

  return value;
}

/**
 * POST /api/internal/chatbot/search
 */
export const POST: APIRoute = async ({
  request,
}) => {
  const bindings =
    env as unknown as ChatbotBindings;

  /**
   * Step 1: Authenticate before processing.
   */
  const denied = requireSyncAuth(
    request,
    bindings.CHATBOT_SYNC_TOKEN,
  );

  if (denied) {
    return denied;
  }

  /**
   * Step 2: Check required bindings.
   */
  if (
    !bindings.DB ||
    !bindings.VECTORIZE ||
    !bindings.GEMINI_API_KEY
  ) {
    return json(
      {
        error:
          "Chatbot search bindings are not configured",
      },
      503,
    );
  }

  let question: string;
  let locale: SiteLocale;
  let topK: number;
  let maxResults: number;

  /**
   * Step 3: Validate request input.
   */
  try {
    const body = await readJson(request);

    if (typeof body.question !== "string") {
      throw new Error(
        "question must be a string",
      );
    }

    question = body.question.trim();

    const requestedLocale = body.locale ?? "en";

    if (
      !isSiteLocale(requestedLocale) ||
      !SITE_LOCALES.includes(requestedLocale)
    ) {
      throw new Error("Invalid or disabled locale");
    }

    locale = requestedLocale;

    if (
      question.length < 3 ||
      question.length > MAX_QUESTION_LENGTH
    ) {
      throw new Error(
        "question must contain 3-1000 characters",
      );
    }

    topK = readInteger(
      body,
      "topK",
      12,
      1,
      20,
    );

    maxResults = readInteger(
      body,
      "maxResults",
      5,
      1,
      5,
    );

    if (maxResults > topK) {
      throw new Error(
        "maxResults cannot exceed topK",
      );
    }
  } catch (error) {
    return json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Invalid request",
      },
      400,
    );
  }

  try {
    /**
     * Step 4: Convert question into
     * a 768-dimensional vector.
     */
    const queryVector =
      await createGeminiEmbedding(
        bindings.GEMINI_API_KEY,
        queryEmbeddingInput(question),
      );

    /**
     * Step 5: Run semantic and keyword retrieval,
     * fuse ranks, then verify live EmDash revisions.
     */
    const hybrid =
      await searchHybridChunks(
        bindings.DB,
        bindings.VECTORIZE,
        question,
        queryVector,
        {
          locale,
          topK,
          maxResults: Math.min(
            topK * 2,
            40,
          ),
        },
      );

    const results: Array<{
      chunkId: string;
      collection: string;
      title: string;
      heading: string | null;
      text: string;
      url: string;
      score: number;
      rrfScore: number;
      vectorRank: number | null;
      keywordRank: number | null;
      vectorScore: number | null;
      keywordScore: number | null;
    }> = [];

    let skipped =
      hybrid.diagnostics.skippedCandidates;

    /**
     * Step 6: Enforce citation URL policy.
     */
    for (const candidate of hybrid.results) {
      if (results.length >= maxResults) {
        break;
      }

      try {
        const url = new URL(candidate.url);

        if (url.protocol !== "https:") {
          skipped++;
          continue;
        }
      } catch {
        skipped++;
        continue;
      }

      /**
       * Step 7: Return verified content and
       * branch-level ranking diagnostics.
       */
      results.push({
        chunkId: candidate.chunkId,
        collection: candidate.collection,
        title: candidate.title,
        heading: candidate.heading,
        text: candidate.text,
        url: candidate.url,
        score: candidate.score,
        rrfScore: candidate.rrfScore,
        vectorRank: candidate.vectorRank,
        keywordRank: candidate.keywordRank,
        vectorScore: candidate.vectorScore,
        keywordScore: candidate.keywordScore,
      });
    }

    /**
     * Step 8: Return retrieval results.
     */
    return json({
      question,
      locale,
      embeddingModel: GEMINI_EMBEDDING_MODEL,
      vectorDimensions: queryVector.length,
      topK,
      matchesFound:
        hybrid.diagnostics.fusedCandidates,
      skipped,
      results,
      retrieval: {
        ...hybrid.diagnostics,
        returnedResults: results.length,
      },

      note:
        results.length === 0
          ? "No current published chunks matched. Check whether indexing has completed."
          : "Results use Reciprocal Rank Fusion across Vectorize and D1 FTS5 BM25.",
    });
  } catch (error) {
    /**
     * Gemini error handling.
     */
    if (error instanceof GeminiEmbeddingError) {
      return json(
        {
          error:
            `Gemini Embedding returned HTTP ${error.httpStatus}`,
        },
        error.httpStatus === 429
          ? 429
          : 502,
      );
    }

    /**
     * Do not expose sensitive error details.
     */
    console.error(
      "[drbulja chatbot search] Failed",
      error,
    );

    return json(
      {
        error: "Hybrid search failed",
      },
      500,
    );
  }
};
