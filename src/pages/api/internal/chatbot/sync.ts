
/**
 * DrBulja chatbot — protected manual indexing API.
 * POST /api/internal/chatbot/sync
 *
 * Dry-run is the default. No automatic indexing on GET.
 */

import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";

import {
  GeminiEmbeddingError,
  isChatCollection,
  pruneUnpublishedChunks,
  requireSyncAuth,
  syncNextPublishedDocument,
  type ChatbotBindings,
} from "@queries/chatbot";
import {
  isSiteLocale,
  SITE_LOCALES,
} from "@site/config/locale";

import {
  homeHref,
  translationHref,
} from "../../../../site/config/url-policy";

export const prerender = false;

const MAX_BODY_BYTES = 4096;
const MAX_CURSOR_LENGTH = 128;

const DEFAULT_SITE_ORIGIN =
  "https://drbulja.chungg02.workers.dev";

type InputObject = Record<string, unknown>;

type RuntimeBindings = ChatbotBindings & {
  EMDASH_SITE_URL?: string;
};

class RequestBodyError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
  ) {
    super(message);
    this.name = "RequestBodyError";
  }
}

/**
 * Return JSON without browser or CDN caching.
 */
function json(
  data: unknown,
  status = 200,
): Response {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Vary": "Authorization",
    },
  });
}

/**
 * Read JSON with a strict byte limit.
 *
 * The limit is enforced even if Content-Length
 * is missing or inaccurate.
 */
async function readSmallJson(
  request: Request,
): Promise<InputObject> {
  const contentType =
    request.headers.get("content-type") ?? "";

  if (
    !/^application\/json(?:\s*;|\s*$)/i.test(contentType)
  ) {
    throw new RequestBodyError(
      415,
      "Content-Type must be application/json",
    );
  }

  const claimedLength = Number(
    request.headers.get("content-length") ?? "0",
  );

  if (claimedLength > MAX_BODY_BYTES) {
    throw new RequestBodyError(
      413,
      "Request body exceeds 4096 bytes",
    );
  }

  const reader = request.body?.getReader();

  if (!reader) {
    throw new RequestBodyError(
      400,
      "JSON body is required",
    );
  }

  const decoder = new TextDecoder("utf-8", {
    fatal: true,
  });

  const parts: string[] = [];
  let byteCount = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) break;

      byteCount += value.byteLength;

      if (byteCount > MAX_BODY_BYTES) {
        await reader.cancel();

        throw new RequestBodyError(
          413,
          "Request body exceeds 4096 bytes",
        );
      }

      parts.push(
        decoder.decode(value, {
          stream: true,
        }),
      );
    }

    parts.push(decoder.decode());
  } finally {
    reader.releaseLock();
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(parts.join(""));
  } catch {
    throw new RequestBodyError(
      400,
      "Invalid JSON body",
    );
  }

  if (
    !parsed ||
    typeof parsed !== "object" ||
    Array.isArray(parsed)
  ) {
    throw new RequestBodyError(
      400,
      "JSON body must be an object",
    );
  }

  return parsed as InputObject;
}

/**
 * Validate entry and revision cursors.
 */
function readCursor(
  input: InputObject,
  key: string,
): string | undefined {
  const value = input[key];

  if (value === undefined) {
    return undefined;
  }

  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > MAX_CURSOR_LENGTH ||
    !/^[A-Za-z0-9._:-]+$/.test(value)
  ) {
    throw new RequestBodyError(
      400,
      `Invalid ${key}`,
    );
  }

  return value;
}

/**
 * Validate integer options without silently
 * changing invalid values.
 */
function readInteger(
  input: InputObject,
  key: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const value = input[key];

  if (value === undefined) {
    return fallback;
  }

  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < min ||
    value > max
  ) {
    throw new RequestBodyError(
      400,
      `${key} must be ${min}–${max}`,
    );
  }

  return value;
}

/**
 * Use the production website origin for
 * source citation URLs.
 *
 * EMDASH_SITE_URL is optional.
 */
function getSiteOrigin(
  bindings: RuntimeBindings,
): string {
  const value =
    bindings.EMDASH_SITE_URL?.trim() ||
    DEFAULT_SITE_ORIGIN;

  const site = new URL(value);

  if (
    site.protocol !== "https:" ||
    site.username ||
    site.password
  ) {
    throw new Error(
      "Invalid EMDASH_SITE_URL configuration",
    );
  }

  return site.origin;
}

/**
 * POST /api/internal/chatbot/sync
 *
 * Actions:
 * - sync: index published content
 * - prune: remove unpublished chunks
 *
 * Authentication:
 * Authorization: Bearer CHATBOT_SYNC_TOKEN
 */
export const POST: APIRoute = async ({
  request,
}) => {
  const bindings =
    env as unknown as RuntimeBindings;

  /**
   * Step 1: Authenticate before reading
   * or processing the request body.
   */
  const denied = requireSyncAuth(
    request,
    bindings.CHATBOT_SYNC_TOKEN,
  );

  if (denied) {
    return denied;
  }

  /**
   * Step 2: Parse and validate JSON.
   */
  let input: InputObject;

  try {
    input = await readSmallJson(request);
  } catch (error) {
    if (error instanceof RequestBodyError) {
      return json(
        { error: error.message },
        error.statusCode,
      );
    }

    return json(
      { error: "Unable to read request body" },
      400,
    );
  }

  try {
    /**
     * Step 3: Validate collection.
     */
    if (!isChatCollection(input.collection)) {
      return json(
        { error: "Invalid collection" },
        400,
      );
    }

    const collection = input.collection;

    const locale = input.locale ?? "en";

    if (
      !isSiteLocale(locale) ||
      !SITE_LOCALES.includes(locale)
    ) {
      return json(
        { error: "Invalid or disabled locale" },
        400,
      );
    }

    /**
     * Step 4: Validate action.
     */
    const action = input.action ?? "sync";

    if (
      action !== "sync" &&
      action !== "prune"
    ) {
      return json(
        { error: "Invalid action" },
        400,
      );
    }

    /**
     * Step 5: Dry-run is enabled by default.
     */
    if (
      input.dryRun !== undefined &&
      typeof input.dryRun !== "boolean"
    ) {
      return json(
        { error: "dryRun must be boolean" },
        400,
      );
    }

    const dryRun = input.dryRun !== false;

    if (!dryRun && !bindings.VECTORIZE) {
      return json(
        { error: "VECTORIZE binding is missing" },
        503,
      );
    }

    /**
     * Step 6: Prune unpublished content.
     */
    if (action === "prune") {
      const result = await pruneUnpublishedChunks(
        bindings,
        collection,
        locale,
        dryRun,
      );

      return json({
        action,
        ...result,
      });
    }

    /**
     * Step 7: Validate indexing cursor.
     */
    const afterId =
      readCursor(input, "afterId") ?? "";

    const expectedRevisionId =
      readCursor(input, "expectedRevisionId");

    const chunkOffset = readInteger(
      input,
      "chunkOffset",
      0,
      0,
      100000,
    );

    const chunkLimit = readInteger(
      input,
      "chunkLimit",
      2,
      1,
      4,
    );

    if (
      chunkOffset > 0 &&
      !expectedRevisionId
    ) {
      return json(
        {
          error:
            "expectedRevisionId required when chunkOffset > 0",
        },
        400,
      );
    }

    /**
     * Gemini is only required for a real sync.
     */
    if (
      !dryRun &&
      !bindings.GEMINI_API_KEY
    ) {
      return json(
        {
          error: "GEMINI_API_KEY secret is missing",
        },
        503,
      );
    }

    /**
     * Step 8: Execute indexing.
     */
    const result =
      await syncNextPublishedDocument(
        bindings,
        {
          collection,
          locale,
          afterId,
          expectedRevisionId,
          chunkOffset,
          chunkLimit,
          dryRun,

          origin: getSiteOrigin(bindings),

          /**
           * Reuse DrBulja's existing
           * WordPress canonical URL policy.
           */
          sourcePath: (type, slug) =>
            type === "pages" &&
            slug === "home"
              ? homeHref(locale)
              : translationHref(
                  type,
                  slug,
                  locale,
                ),
        },
      );

    /**
     * Step 9: Return conflict and
     * validation errors with HTTP statuses.
     */
    if ("conflict" in result) {
      return json(result, 409);
    }

    if ("validationError" in result) {
      return json(result, 422);
    }

    return json({
      action,
      ...result,
    });
  } catch (error) {
    /**
     * Client input validation error.
     */
    if (error instanceof RequestBodyError) {
      return json(
        { error: error.message },
        error.statusCode,
      );
    }

    /**
     * Gemini API error.
     */
    if (error instanceof GeminiEmbeddingError) {
      return json(
        {
          error:
            `Gemini Embedding failed (HTTP ${error.httpStatus})`,
        },
        error.httpStatus === 429
          ? 429
          : 502,
      );
    }

    /**
     * Unexpected error.
     *
     * Never return stack traces, SQL details
     * or secrets to API callers.
     */
    console.error(
      "[drbulja chatbot sync]",
      error,
    );

    return json(
      {
        error:
          "Indexing failed; retry the same cursor",
      },
      500,
    );
  }
};
