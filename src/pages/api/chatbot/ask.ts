/**
 * DrBulja Public Chatbot API
 *
 * POST /api/chatbot/ask
 *
 * Security:
 * - Same-origin requests
 * - Cloudflare Rate Limiting
 * - Cloudflare Turnstile verification
 * - Internal RAG authentication on server
 *
 * Never expose GEMINI_API_KEY or CHATBOT_SYNC_TOKEN
 * to the browser.
 */

import type { APIRoute } from "astro";

import { env } from "cloudflare:workers";
import {
  isSiteLocale,
  SITE_LOCALES,
  type SiteLocale,
} from "@site/config/locale";

import { POST as internalAnswer } from "../internal/chatbot/answer";

import {
  beginConversationTurn,
  finishConversationTurn,
  parseConversationId,
  type ConversationOutcome,
  type ConversationTurnHandle,
} from "@queries/chatbot";

export const prerender = false;

const MAX_REQUEST_BYTES = 16_384;
const MAX_QUESTION_LENGTH = 600;
const MAX_HISTORY_MESSAGES = 6;
const MAX_HISTORY_MESSAGE_LENGTH = 1_200;

const TURNSTILE_ACTION = "chatbot_ask";
const VERIFICATION_COOKIE = "__Host-drbulja-chat-verification";
const VERIFICATION_SESSION_SECONDS = 8 * 60 * 60;
const VERIFICATION_SESSION_MS = VERIFICATION_SESSION_SECONDS * 1000;

interface VerificationSessionPayload {
  version: 1;
  issuedAt: number;
  expiresAt: number;
  hostname: string;
}

interface RateLimitBinding {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

interface PublicBindings {
  DB?: D1Database;
  CHATBOT_SYNC_TOKEN?: string;
  CHATBOT_TURNSTILE_SECRET?: string;
  CHATBOT_PUBLIC_ENABLED?: string;
  CHATBOT_RATE_LIMIT?: RateLimitBinding;
}

/**
 * JSON response without caching.
 */
function json(
  value: unknown,
  status = 200,
  extraHeaders?: HeadersInit,
): Response {
  const headers = new Headers({
    "Cache-Control": "no-store",
    "Content-Security-Policy": "default-src 'none'",
    "X-Content-Type-Options": "nosniff",
    "X-Robots-Tag": "noindex, nofollow",
  });

  if (extraHeaders) {
    new Headers(extraHeaders).forEach((headerValue, headerName) => {
      headers.append(headerName, headerValue);
    });
  }

  return Response.json(value, {
    status,
    headers,
  });
}

interface ConversationTurn {
  role: "user" | "assistant";
  content: string;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function fromBase64Url(value: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) {
    return null;
  }

  const base64 = value
    .replace(/-/g, "+")
    .replace(/_/g, "/")
    .padEnd(Math.ceil(value.length / 4) * 4, "=");

  try {
    const binary = atob(base64);
    return Uint8Array.from(binary, (character) => character.charCodeAt(0));
  } catch {
    return null;
  }
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

async function verificationKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    {
      name: "HMAC",
      hash: "SHA-256",
    },
    false,
    ["sign", "verify"],
  );
}

function verificationSigningInput(encodedPayload: string): ArrayBuffer {
  return toArrayBuffer(
    new TextEncoder().encode(`drbulja-chat-verification.v1.${encodedPayload}`),
  );
}

async function createVerificationSession(
  secret: string,
  hostname: string,
): Promise<{
  token: string;
  expiresAt: number;
}> {
  const issuedAt = Date.now();
  const expiresAt = issuedAt + VERIFICATION_SESSION_MS;
  const payload: VerificationSessionPayload = {
    version: 1,
    issuedAt,
    expiresAt,
    hostname: hostname.toLowerCase(),
  };
  const encodedPayload = toBase64Url(
    new TextEncoder().encode(JSON.stringify(payload)),
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    await verificationKey(secret),
    verificationSigningInput(encodedPayload),
  );

  return {
    token: `${encodedPayload}.${toBase64Url(new Uint8Array(signature))}`,
    expiresAt,
  };
}

function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get("cookie");
  if (!header) return null;

  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 1) continue;

    if (part.slice(0, separator).trim() === name) {
      return part.slice(separator + 1).trim();
    }
  }

  return null;
}

async function readVerificationSession(
  request: Request,
  secret: string,
  expectedHostname: string,
): Promise<number | null> {
  const token = readCookie(request, VERIFICATION_COOKIE);

  if (!token || token.length > 2048) {
    return null;
  }

  const parts = token.split(".");
  if (parts.length !== 2) return null;

  const [encodedPayload, encodedSignature] = parts;
  const payloadBytes = fromBase64Url(encodedPayload);
  const signature = fromBase64Url(encodedSignature);

  if (!payloadBytes || !signature) return null;

  const validSignature = await crypto.subtle.verify(
    "HMAC",
    await verificationKey(secret),
    toArrayBuffer(signature),
    verificationSigningInput(encodedPayload),
  );

  if (!validSignature) return null;

  let payload: VerificationSessionPayload;

  try {
    payload = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(payloadBytes),
    ) as VerificationSessionPayload;
  } catch {
    return null;
  }

  const now = Date.now();

  if (
    payload.version !== 1 ||
    !Number.isSafeInteger(payload.issuedAt) ||
    !Number.isSafeInteger(payload.expiresAt) ||
    payload.hostname !== expectedHostname.toLowerCase() ||
    payload.issuedAt > now + 60_000 ||
    payload.expiresAt <= now ||
    payload.expiresAt - payload.issuedAt !== VERIFICATION_SESSION_MS
  ) {
    return null;
  }

  return payload.expiresAt;
}

function verificationCookie(token: string): string {
  return [
    `${VERIFICATION_COOKIE}=${token}`,
    "Path=/",
    "HttpOnly",
    "Secure",
    "SameSite=Strict",
    `Max-Age=${VERIFICATION_SESSION_SECONDS}`,
  ].join("; ");
}

function clearVerificationCookie(): string {
  return [
    `${VERIFICATION_COOKIE}=`,
    "Path=/",
    "HttpOnly",
    "Secure",
    "SameSite=Strict",
    "Max-Age=0",
  ].join("; ");
}

/**
 * Read bounded JSON input.
 */
async function readBody(request: Request): Promise<{
  question: string;
  locale: SiteLocale;
  turnstileToken: string;
  history: ConversationTurn[];
  conversationId: string;
}> {
  const type = request.headers.get("content-type") ?? "";

  if (!/^application\/json(?:\s*;|\s*$)/i.test(type)) {
    throw new Error("Content-Type must be application/json");
  }

  const reader = request.body?.getReader();

  if (!reader) {
    throw new Error("JSON body is required");
  }

  let size = 0;
  const chunks: Uint8Array[] = [];

  try {
    while (true) {
      const { value, done } = await reader.read();

      if (done) break;

      size += value.byteLength;

      if (size > MAX_REQUEST_BYTES) {
        await reader.cancel();

        throw new Error("Request body is too large");
      }

      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(size);
  let offset = 0;

  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(bytes),
    );
  } catch {
    throw new Error("Invalid JSON or UTF-8");
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("JSON body must be an object");
  }

  const value = parsed as Record<string, unknown>;

  if (typeof value.question !== "string") {
    throw new Error("question must be a string");
  }

  const question = value.question.trim();

  const locale = value.locale ?? "en";

  if (!isSiteLocale(locale) || !SITE_LOCALES.includes(locale)) {
    throw new Error("Invalid or disabled locale");
  }

  if (question.length < 3 || question.length > MAX_QUESTION_LENGTH) {
    throw new Error("question must contain 3-600 characters");
  }

  if (
    value.turnstileToken !== undefined &&
    typeof value.turnstileToken !== "string"
  ) {
    throw new Error("turnstileToken must be a string");
  }

  const turnstileToken =
    typeof value.turnstileToken === "string" ? value.turnstileToken.trim() : "";

  if (turnstileToken.length > 2048) {
    throw new Error("turnstileToken is too long");
  }

  const rawHistory = value.history ?? [];

  if (!Array.isArray(rawHistory) || rawHistory.length > MAX_HISTORY_MESSAGES) {
    throw new Error(
      `history must contain at most ${MAX_HISTORY_MESSAGES} messages`,
    );
  }

  const history: ConversationTurn[] = rawHistory.map((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new Error("history messages must be objects");
    }

    const message = item as Record<string, unknown>;
    if (
      (message.role !== "user" && message.role !== "assistant") ||
      typeof message.content !== "string"
    ) {
      throw new Error("history messages must have a valid role and content");
    }

    const content = message.content.trim();
    if (content.length < 1 || content.length > MAX_HISTORY_MESSAGE_LENGTH) {
      throw new Error(
        `history message content must contain 1-${MAX_HISTORY_MESSAGE_LENGTH} characters`,
      );
    }

    return {
      role: message.role,
      content,
    };
  });

  return {
    question,
    locale,
    turnstileToken,
    history,
    conversationId: parseConversationId(value.conversationId),
  };
}

/**
 * Verify Turnstile token on Cloudflare.
 */
async function verifyTurnstile(
  secret: string,
  token: string,
  expectedHostname: string,
  remoteIp: string | null,
): Promise<boolean> {
  const fields = new URLSearchParams({
    secret,
    response: token,
  });

  if (remoteIp) {
    fields.set("remoteip", remoteIp);
  }

  const response = await fetch(
    "https://challenges.cloudflare.com/turnstile/v0/siteverify",
    {
      method: "POST",

      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },

      body: fields,

      signal: AbortSignal.timeout(10000),
    },
  );

  if (!response.ok) {
    throw new Error("Turnstile verification unavailable");
  }

  const data = (await response.json()) as {
    success?: boolean;
    hostname?: string;
    action?: string;
  };

  return (
    data.success === true &&
    data.hostname?.toLowerCase() === expectedHostname.toLowerCase() &&
    data.action === TURNSTILE_ACTION
  );
}

/**
 * Public chatbot endpoint.
 */
export const POST: APIRoute = async (context) => {
  const bindings = env as unknown as PublicBindings;

  const { request } = context;

  const current = new URL(request.url);

  /**
   * 1. Feature switch.
   *
   * Public access is disabled until
   * security configuration is ready.
   */
  if (bindings.CHATBOT_PUBLIC_ENABLED !== "true") {
    return json(
      {
        error: "Public chatbot is not enabled",
      },
      503,
    );
  }

  /**
   * 2. Required security bindings.
   */
  if (
    !bindings.CHATBOT_SYNC_TOKEN ||
    !bindings.CHATBOT_TURNSTILE_SECRET ||
    !bindings.CHATBOT_RATE_LIMIT
  ) {
    return json(
      {
        error: "Public chatbot security is not configured",
      },
      503,
    );
  }

  /**
   * 3. Same-origin check.
   *
   * This does not replace Turnstile.
   */
  const origin = request.headers.get("origin");

  if (!origin || origin !== current.origin) {
    return json(
      {
        error: "Forbidden origin",
      },
      403,
    );
  }

  /**
   * 4. Validate request.
   */
  let input: Awaited<ReturnType<typeof readBody>>;

  try {
    input = await readBody(request);
  } catch (error) {
    return json(
      {
        error: error instanceof Error ? error.message : "Invalid request",
      },
      400,
    );
  }

  /**
   * 5. Cloudflare Rate Limiting.
   *
   * Approximate limit per Cloudflare
   * location, using visitor IP.
   */
  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";

  try {
    const result = await bindings.CHATBOT_RATE_LIMIT.limit({
      key: `chatbot:${ip}`,
    });

    if (!result.success) {
      return json(
        {
          error: "Too many questions. Please try again later.",
        },
        429,
      );
    }
  } catch {
    return json(
      {
        error: "Rate limiting is unavailable",
      },
      503,
    );
  }

  /**
   * 6. Verify an existing signed session, or redeem one
   * single-use Turnstile token and mint a new session.
   */
  let verificationExpiresAt: number | null = null;

  try {
    verificationExpiresAt = await readVerificationSession(
      request,
      bindings.CHATBOT_SYNC_TOKEN,
      current.hostname,
    );
  } catch {
    verificationExpiresAt = null;
  }

  let responseCookie: string | undefined;

  if (!verificationExpiresAt) {
    if (!input.turnstileToken) {
      return json(
        {
          error: "Human verification is required",
          code: "verification_required",
        },
        403,
        {
          "Set-Cookie": clearVerificationCookie(),
        },
      );
    }

    try {
      const verified = await verifyTurnstile(
        bindings.CHATBOT_TURNSTILE_SECRET,
        input.turnstileToken,
        current.hostname,
        request.headers.get("cf-connecting-ip"),
      );

      if (!verified) {
        return json(
          {
            error: "Human verification failed",
            code: "verification_required",
          },
          403,
          {
            "Set-Cookie": clearVerificationCookie(),
          },
        );
      }

      const session = await createVerificationSession(
        bindings.CHATBOT_SYNC_TOKEN,
        current.hostname,
      );

      verificationExpiresAt = session.expiresAt;
      responseCookie = verificationCookie(session.token);
    } catch {
      return json(
        {
          error: "Human verification is temporarily unavailable",
        },
        503,
      );
    }
  }

  const verifiedResponse = {
    verified: true,
    verificationExpiresAt,
  } as const;
  const verifiedHeaders = responseCookie
    ? { "Set-Cookie": responseCookie }
    : undefined;

  // Record only questions accepted by the existing security checks. No raw IP,
  // verification token, browser-supplied transcript, or provider prompt is stored.
  let storedTurn: ConversationTurnHandle | undefined;
  try {
    if (bindings.DB) {
      storedTurn = await beginConversationTurn(bindings.DB, input);
    } else {
      console.error("[chatbot history] D1 binding unavailable");
    }
  } catch {
    console.error("[chatbot history] Could not persist question");
  }

  async function persistOutcome(
    outcome: ConversationOutcome,
  ): Promise<boolean> {
    if (!storedTurn || !bindings.DB) return false;
    try {
      await finishConversationTurn(bindings.DB, storedTurn, outcome);
      return true;
    } catch {
      // Fail open: an unavailable history database must not break the RAG answer.
      console.error("[chatbot history] Could not persist outcome");
      return false;
    }
  }

  async function recordedError(
    error: string,
    httpStatus: number,
  ): Promise<Response> {
    const historyStored = await persistOutcome({ status: "error", httpStatus });
    return json(
      { ...verifiedResponse, error, historyStored },
      httpStatus,
      verifiedHeaders,
    );
  }

  /**
   * 7. Build an authenticated request.
   *
   * The internal token stays inside
   * the Cloudflare Worker.
   *
   * No external HTTP request to
   * the same Worker is needed.
   */
  const internalRequest = new Request(
    new URL("/api/internal/chatbot/answer", current.origin),
    {
      method: "POST",

      headers: {
        Authorization: `Bearer ${bindings.CHATBOT_SYNC_TOKEN}`,

        "Content-Type": "application/json",
      },

      body: JSON.stringify({
        question: input.question,
        locale: input.locale,
        history: input.history,
        model: "@cf/deepseek-ai/deepseek-v4.1-flash-1017",
      }),
    },
  );

  /**
   * 8. Reuse the existing RAG API.
   */
  let result: Response;

  try {
    result = await internalAnswer({
      ...context,
      request: internalRequest,
    });
  } catch {
    return recordedError("Unable to process your question", 502);
  }

  /**
   * 9. Sanitize upstream failures.
   */
  if (!result.ok) {
    const code =
      result.status === 429 ? 429 : result.status === 504 ? 504 : 502;

    return recordedError(
      code === 429
        ? "The assistant is busy. Please try again later."
        : "The assistant is temporarily unavailable.",
      code,
    );
  }

  /**
   * 10. Read and validate the response.
   */
  let payload: unknown;

  try {
    payload = await result.json();
  } catch {
    return recordedError("Invalid assistant response", 502);
  }

  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return recordedError("Invalid assistant response", 502);
  }

  const answer = payload as Record<string, unknown>;

  if (typeof answer.answer !== "string" || !answer.answer.trim()) {
    return recordedError("Invalid assistant response", 502);
  }

  const historyStored = await persistOutcome({
    status: "answered",
    answer: answer.answer,
    sources: answer.sources,
    model: answer.model,
    incomplete: answer.incomplete === true,
    degraded: answer.degraded === true,
  });

  /**
   * 11. Return public-safe fields.
   */
  return json(
    {
      ...verifiedResponse,
      historyStored,
      question: input.question,
      locale: input.locale,

      answer: answer.answer,

      model: typeof answer.model === "string" ? answer.model : undefined,

      sources: Array.isArray(answer.sources) ? answer.sources : [],

      incomplete: answer.incomplete === true,

      degraded: answer.degraded === true,
    },
    200,
    verifiedHeaders,
  );
};
