/**
 * DrBulja AI Chatbot — Preflight Verification
 *
 * Checks:
 * - Required source files
 * - Cloudflare bindings
 * - Portable Text extraction
 * - MathML and table conversion
 * - Scientific chunking
 * - Safe FTS5 query construction and RRF ranking
 * - Internal API authentication
 * - Optional deployed API health
 *
 * Read-only. No provider requests or database writes.
 *
 * Requires Node.js 22.12+
 * Run with --experimental-strip-types.
 */

import assert from "node:assert/strict";
import {
  readFileSync,
  existsSync,
} from "node:fs";

import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  extractScientificSections,
} from "../src/queries/chatbot/portable-text.ts";

import {
  createTextChunks,
} from "../src/queries/chatbot/chunker.ts";

import {
  validSyncToken,
  requireSyncAuth,
} from "../src/queries/chatbot/auth.ts";

import {
  HYBRID_RRF_K,
  buildKeywordMatchQuery,
  buildStrictKeywordMatchQuery,
  extractKeywordTerms,
  fuseHybridRanks,
  rerankHybridCandidates,
} from "../src/queries/chatbot/hybrid-search.ts";

import {
  detectAnswerMode,
  selectEvidenceContexts,
} from "../src/queries/chatbot/evidence.ts";

import {
  extractGraphEntities,
  indexChatbotGraphChunk,
  normalizeGraphTerm,
} from "../src/queries/chatbot/graph.ts";

import {
  detectPublishedCountQuestion,
  formatPublishedCountAnswer,
} from "../src/queries/chatbot/structured-query.ts";

import {
  detectQuestionLanguage,
} from "../src/queries/chatbot/response-language.ts";

import {
  sharedQuestionCount,
  summarizeChatbotUsage,
} from "../src/queries/chatbot/usage.ts";

const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

const requiredFiles = [
  "src/queries/chatbot/portable-text.ts",
  "src/queries/chatbot/chunker.ts",
  "src/queries/chatbot/extract-content.ts",
  "src/queries/chatbot/gemini-embedding.ts",
  "src/queries/chatbot/vectorize.ts",
  "src/queries/chatbot/hybrid-search.ts",
  "src/queries/chatbot/graph.ts",
  "src/queries/chatbot/evidence.ts",
  "src/queries/chatbot/response-language.ts",
  "src/queries/chatbot/structured-query.ts",
  "src/queries/chatbot/usage.ts",
  "src/queries/chatbot/sync.ts",
  "src/queries/chatbot/scheduled-sync.ts",
  "src/queries/chatbot/auth.ts",
  "src/queries/chatbot/index.ts",

  "src/pages/api/internal/chatbot/sync.ts",
  "src/pages/api/internal/chatbot/search.ts",
  "src/pages/api/internal/chatbot/answer.ts",
  "src/pages/api/chatbot/ask.ts",
  "src/site/components/DrBuljaChatbot.astro",

  "migrations/0001_chatbot_hybrid_search.sql",
  "migrations/0002_chatbot_multilingual_sync.sql",
  "migrations/0003_chatbot_graph_search.sql",
  "migrations/0004_chatbot_model_usage.sql",

  "scripts/chatbot-sync.mjs",
  "scripts/chatbot-usage-report.mjs",
  "scripts/chatbot-model-benchmark.mjs",
  "scripts/build-chatbot-benchmark-report.ps1",
  "benchmarks/drbulja-chatbot-30-questions.json",
];

/**
 * Run a synchronous test.
 */
function step(name, test) {
  test();
  console.log(`PASS ${name}`);
}

async function asyncStep(name, test) {
  await test();
  console.log(`PASS ${name}`);
}

/**
 * Test 1: Validate source files and bindings.
 */
function validateFiles() {
  const missing = requiredFiles.filter(
    (file) => !existsSync(path.join(root, file)),
  );

  assert.equal(
    missing.length,
    0,
    `Missing files:\n${missing.join("\n")}`,
  );

  const config = readFileSync(
    path.join(root, "wrangler.jsonc"),
    "utf8",
  );

  assert.match(
    config,
    /"binding"\s*:\s*"DB"/,
  );

  assert.match(
    config,
    /"binding"\s*:\s*"VECTORIZE"/,
  );

  assert.match(
    config,
    /"index_name"\s*:\s*"drbulja-chatbot"/,
  );

  assert.match(
    config,
    /"ai"\s*:\s*\{[\s\S]*?"binding"\s*:\s*"AI"/,
    "Missing Cloudflare Workers AI binding",
  );

  const migration = readFileSync(
    path.join(
      root,
      "migrations/0001_chatbot_hybrid_search.sql",
    ),
    "utf8",
  );

  assert.match(
    migration,
    /CREATE VIRTUAL TABLE IF NOT EXISTS chatbot_chunks_fts USING fts5/i,
  );

  assert.match(
    migration,
    /CREATE TRIGGER IF NOT EXISTS chatbot_chunks_fts_update/i,
  );

  assert.match(
    migration,
    /VALUES \('rebuild'\)/i,
  );

  const graphMigration = readFileSync(
    path.join(
      root,
      "migrations/0003_chatbot_graph_search.sql",
    ),
    "utf8",
  );

  assert.match(
    graphMigration,
    /CREATE TABLE IF NOT EXISTS chatbot_graph_nodes/i,
  );
  assert.match(
    graphMigration,
    /CREATE TABLE IF NOT EXISTS chatbot_graph_edges/i,
  );
  assert.match(
    graphMigration,
    /CREATE TABLE IF NOT EXISTS chatbot_graph_aliases/i,
  );
  assert.match(
    graphMigration,
    /CREATE TRIGGER IF NOT EXISTS chatbot_graph_chunk_delete/i,
    "Deleting an authoritative chunk must remove its graph evidence",
  );

  const usageMigration = readFileSync(
    path.join(
      root,
      "migrations/0004_chatbot_model_usage.sql",
    ),
    "utf8",
  );

  assert.match(
    usageMigration,
    /CREATE TABLE IF NOT EXISTS chatbot_model_usage/i,
    "Model comparisons require persistent D1 usage measurements",
  );
  assert.doesNotMatch(
    usageMigration,
    /question_text|answer_text|ip_address/i,
    "Usage measurements must not retain raw visitor content or IP addresses",
  );

  const hybridRoute = readFileSync(
    path.join(
      root,
      "src/queries/chatbot/hybrid-search.ts",
    ),
    "utf8",
  );

  assert.match(
    hybridRoute,
    /safeGraphSearch\(/,
    "Hybrid retrieval must query the D1 graph branch",
  );
  assert.match(
    hybridRoute,
    /graphMatches/,
    "Graph ranks must participate in weighted RRF",
  );

  const answerRoute = readFileSync(
    path.join(
      root,
      "src/pages/api/internal/chatbot/answer.ts",
    ),
    "utf8",
  );

  assert.match(
    answerRoute,
    /const OPENAI_CHAT_MODEL = "gpt-4o-mini"/,
    "Answer generation must use the selected OpenAI gpt-4o-mini model",
  );

  assert.match(
    answerRoute,
    /https:\/\/api\.openai\.com\/v1\/chat\/completions/,
    "Answer generation must use the OpenAI Chat Completions endpoint",
  );

  assert.match(
    answerRoute,
    /signal: AbortSignal\.timeout\(options\.timeoutMs\)/,
    "OpenAI generation must have a bounded timeout",
  );

  assert.match(
    answerRoute,
    /"@cf\/deepseek-ai\/deepseek-v4\.1-flash-1017"/,
    "The protected benchmark must support the selected Cloudflare DeepSeek model",
  );

  assert.match(
    answerRoute,
    /const GPT6_LUNA_CHAT_MODEL = "gpt-6-luna"/,
    "The protected benchmark must support the selected OpenAI GPT-6 Luna model",
  );

  assert.match(
    answerRoute,
    /model === GPT6_LUNA_CHAT_MODEL[\s\S]*reasoning_effort: "low"/,
    "GPT-6 Luna benchmark generation must use bounded low reasoning effort",
  );

  assert.match(
    answerRoute,
    /const DEFAULT_CHAT_MODEL = OPENAI_CHAT_MODEL/,
    "Public chatbot traffic must continue to default to gpt-4o-mini",
  );

  assert.match(
    answerRoute,
    /CHATBOT_EVAL_TOKEN/,
    "Benchmark model selection must require a separate internal token",
  );

  assert.match(
    answerRoute,
    /generateDeepSeekAnswer\(/,
    "Benchmark generation must execute DeepSeek through Workers AI",
  );

  assert.match(
    answerRoute,
    /reasoning_effort: "high"/,
    "DeepSeek benchmark generation must retain its tested high reasoning mode",
  );

  assert.match(
    answerRoute,
    /CHAT_MAX_COMPLETION_TOKENS = 2_048/,
    "OpenAI output must use a bounded token limit",
  );

  assert.match(
    answerRoute,
    /primary\.finishReason !== "length"/,
    "A length-truncated OpenAI answer must not be returned to visitors",
  );

  assert.match(
    answerRoute,
    /contextualRetrievalQuestion\(/,
    "Follow-up questions must use bounded conversation context for retrieval",
  );

  assert.match(
    answerRoute,
    /conversationHistory: history/,
    "The generator must receive validated conversation history",
  );

  assert.match(
    answerRoute,
    /const choice = result\.choices\[0\]/,
    "OpenAI Chat Completions output must be decoded",
  );

  assert.match(
    answerRoute,
    /prompt_tokens/,
    "OpenAI prompt token usage must be captured",
  );

  assert.match(
    answerRoute,
    /recordChatbotModelUsage\(/,
    "Model usage must be recorded for later comparison",
  );

  const publicAnswerRoute = readFileSync(
    path.join(
      root,
      "src/pages/api/chatbot/ask.ts",
    ),
    "utf8",
  );

  assert.doesNotMatch(
    publicAnswerRoute,
    /model:\s*input\.model/,
    "The public chatbot must not allow browser-selected generation models",
  );

  const benchmarkQuestions = JSON.parse(
    readFileSync(
      path.join(
        root,
        "benchmarks/drbulja-chatbot-30-questions.json",
      ),
      "utf8",
    ),
  );

  assert.equal(
    benchmarkQuestions.length,
    30,
    "The supplied benchmark must contain exactly 30 questions",
  );
  assert.deepEqual(
    benchmarkQuestions.map((item) => item.number),
    Array.from({ length: 30 }, (_, index) => index + 1),
    "Benchmark question numbers must be unique and sequential",
  );
  assert.equal(
    benchmarkQuestions[29].historyFrom,
    29,
    "Question 30 must retain its dependency on question 29",
  );

  assert.match(
    answerRoute,
    /selectEvidenceContexts\(/,
    "Answer generation must use deterministic compact evidence selection",
  );

  assert.match(
    answerRoute,
    /evidenceBlocks: contexts/,
    "The generator must receive explicit numbered evidence blocks",
  );

  assert.match(
    answerRoute,
    /using keyword retrieval/i,
    "Embedding failures must retain keyword retrieval",
  );

  assert.match(
    answerRoute,
    /QUERY_EMBEDDING_TIMEOUT_MS = 4_000/,
    "Interactive embedding must have a short latency budget",
  );

  assert.match(
    answerRoute,
    /CHAT_GENERATION_TIMEOUT_MS = 28_000/,
    "OpenAI generation must have a bounded latency budget",
  );

  assert.match(
    answerRoute,
    /model: "extractive-fallback"/,
    "Slow generation must degrade to published source excerpts",
  );

  const scheduledSync = readFileSync(
    path.join(root, "src/queries/chatbot/scheduled-sync.ts"),
    "utf8",
  );

  assert.match(
    scheduledSync,
    /MAX_BATCHES_PER_TICK = 2/,
    "Scheduled indexing must reserve free embedding quota for visitors",
  );

  assert.match(
    scheduledSync,
    /chunkLimit: 1/,
    "Scheduled indexing must keep each free-tier batch bounded",
  );

  assert.match(
    answerRoute,
    /Answer in the same language as the user's question\./,
    "Answers must follow the user's question language",
  );

  assert.match(
    answerRoute,
    /Write inline formulas as LaTeX inside \$\.\.\.\$ and display formulas inside \$\$\.\.\.\$\$/,
    "Scientific answers must request consistent LaTeX delimiters",
  );

  assert.doesNotMatch(
    answerRoute,
    /Answer only in .*active website language/i,
    "The content locale must not force the response language",
  );

  const widgetSource = readFileSync(
    path.join(
      root,
      "src/site/components/DrBuljaChatbot.astro",
    ),
    "utf8",
  );

  assert.match(
    widgetSource,
    /drbulja-chatbot:conversation:v\$\{HISTORY_STORAGE_VERSION\}:\$\{locale\}/,
    "Conversation history must use locale-scoped browser storage",
  );

  assert.match(
    widgetSource,
    /window\.localStorage\.removeItem\(storageKey\)/,
    "New chat must clear the stored conversation",
  );

  assert.match(
    widgetSource,
    /data-dbc-new-chat/,
    "The chatbot must expose a New chat control",
  );

  assert.doesNotMatch(
    widgetSource,
    /history:\s*requestHistory/,
    "Browser conversation history must not be sent to the API implicitly",
  );

  assert.match(
    widgetSource,
    /function showTypingIndicator\(\): HTMLElement/,
    "The chatbot must show a waiting indicator while an answer is generated",
  );

  assert.match(
    widgetSource,
    /@keyframes dbc-typing-bounce/,
    "The waiting indicator must include the Messenger-style dot animation",
  );

  assert.match(
    widgetSource,
    /animation: dbc-typing-bounce 0\.78s ease-in-out infinite both !important/,
    "The typing dots must override the site-wide animation reset and keep bouncing",
  );

  assert.doesNotMatch(
    widgetSource,
    /^\s*import katex from "katex"/m,
    "KaTeX must not inflate the chatbot's initial page-load bundle",
  );

  assert.match(
    widgetSource,
    /Promise\.all\(\[\s*import\("katex"\),\s*import\("katex\/dist\/katex\.min\.css"\)/,
    "Scientific answers must lazy-load the local KaTeX renderer and styles",
  );

  assert.match(
    widgetSource,
    /katex\.render\(expression, element, \{[\s\S]*?trust: false/,
    "Untrusted model formulas must render with KaTeX trust disabled",
  );

  assert.match(
    widgetSource,
    /renderAssistantContent\(bubble, text\)/,
    "Assistant Markdown and formulas must use the safe rich-text renderer",
  );

  assert.doesNotMatch(
    widgetSource,
    /bubble\.innerHTML\s*=/,
    "Untrusted model output must never be assigned to innerHTML",
  );

  assert.match(
    widgetSource,
    /drbulja-chatbot:verification:v\$\{VERIFICATION_STORAGE_VERSION\}/,
    "The browser must remember the verified-session marker across page loads",
  );

  assert.match(
    widgetSource,
    /if \(!verifiedSession\) \{\s*resetVerification\(\);/,
    "A valid verification session must not reset Turnstile after every answer",
  );

  assert.match(
    widgetSource,
    /payload\.code === "verification_required"/,
    "An expired server session must make the widget request verification again",
  );

  const publicAskRoute = readFileSync(
    path.join(
      root,
      "src/pages/api/chatbot/ask.ts",
    ),
    "utf8",
  );

  assert.match(
    publicAskRoute,
    /__Host-drbulja-chat-verification/,
    "Verified chatbot sessions must use a host-only secure cookie",
  );

  assert.match(
    publicAskRoute,
    /"HttpOnly"[\s\S]*?"Secure"[\s\S]*?"SameSite=Strict"/,
    "The verification cookie must remain inaccessible to browser scripts and same-site only",
  );

  assert.match(
    publicAskRoute,
    /crypto\.subtle\.(?:sign|verify)\(\s*"HMAC"/,
    "The verification session must be signed with HMAC",
  );

  assert.match(
    publicAskRoute,
    /code: "verification_required"/,
    "The API must distinguish an expired session from an answer-generation failure",
  );

  const vectorizeSource = readFileSync(
    path.join(root, "src/queries/chatbot/vectorize.ts"),
    "utf8",
  );
  assert.match(
    vectorizeSource,
    /filter:\s*\{\s*locale\s*\}/,
    "Vectorize queries must enforce exact locale metadata",
  );

  const multilingualMigration = readFileSync(
    path.join(root, "migrations/0002_chatbot_multilingual_sync.sql"),
    "utf8",
  );
  assert.match(
    multilingualMigration,
    /CREATE TABLE IF NOT EXISTS chatbot_sync_cursors/i,
  );
  assert.match(
    multilingualMigration,
    /lease_until/i,
    "Scheduled sync cursors require a concurrency lease",
  );
}

/**
 * Test 2: Portable Text, formulas and tables.
 */
function validateTextPipeline() {
  const fixture = [
    {
      _type: "block",
      style: "h2",
      children: [
        {
          _type: "span",
          text: "Microwave filters",
        },
      ],
    },
    {
      _type: "block",
      style: "normal",
      children: [
        {
          _type: "span",
          text:
            "Nematic liquid crystals can tune microwave filters.",
        },
      ],
    },
    {
      _type: "htmlBlock",
      html:
        "<p>Equation: <math><mfrac><mi>a</mi><mi>b</mi></mfrac></math></p>",
    },
    {
      _type: "table",
      rows: [
        {
          cells: [
            {
              content: [
                {
                  _type: "span",
                  text: "Frequency",
                },
              ],
            },
            {
              content: [
                {
                  _type: "span",
                  text: "3.6 GHz",
                },
              ],
            },
          ],
        },
      ],
    },
    {
      _type: "htmlBlock",
      html:
        '<p>[1] Reference paper</p><script>BAD_SCRIPT</script>',
    },
  ];

  const sections =
    extractScientificSections(fixture);

  const text = sections
    .map((section) => section.text)
    .join("\n");

  assert.ok(
    sections.length >= 3,
    "No scientific sections extracted",
  );

  assert.match(
    text,
    /Nematic liquid crystals/,
  );

  assert.match(
    text,
    /\(a\)\/\(b\)/,
  );

  assert.match(
    text,
    /Frequency\s*\|\s*3\.6 GHz/,
  );

  assert.match(
    text,
    /\[1\] Reference paper/,
  );

  assert.doesNotMatch(
    text,
    /BAD_SCRIPT/,
  );

  /**
   * Test chunk splitting.
   */
  const chunks = createTextChunks(
    sections,
    {
      maxCharacters: 600,
    },
  );

  assert.ok(
    chunks.length > 0,
    "No chunks created",
  );

  assert.equal(
    chunks[0].heading,
    "Microwave filters",
  );

  chunks.forEach((chunk, index) => {
    assert.equal(
      chunk.chunkIndex,
      index,
    );

    assert.ok(
      chunk.body.trim().length > 0,
    );
  });

  /**
   * Test JSON string input.
   */
  assert.deepEqual(
    extractScientificSections(
      JSON.stringify(fixture),
    ),
    sections,
  );
}

/**
 * Test 3: Internal Bearer authentication.
 */
function validateAuth() {
  const secret =
    "0123456789abcdef0123456789abcdef0123456789abcdef";

  const request = (token) =>
    new Request(
      "https://example.invalid/",
      {
        headers: token
          ? {
              authorization:
                `Bearer ${token}`,
            }
          : {},
      },
    );

  assert.equal(
    validSyncToken(
      request(secret),
      secret,
    ),
    true,
  );

  assert.equal(
    validSyncToken(
      request("wrong-token"),
      secret,
    ),
    false,
  );

  assert.equal(
    validSyncToken(
      request(null),
      secret,
    ),
    false,
  );

  assert.equal(
    requireSyncAuth(
      request(null),
      secret,
    )?.status,
    401,
  );

  assert.equal(
    requireSyncAuth(
      request(null),
      undefined,
    )?.status,
    503,
  );
}

/**
 * Test 4: Safe keyword queries and deterministic RRF.
 */
function validateHybridRetrieval() {
  assert.equal(
    buildKeywordMatchQuery(
      'S11 " OR title:* 2.4 GHz',
    ),
    '"S11" OR "title" OR "2" OR "4" OR "GHz"',
  );

  assert.deepEqual(
    extractKeywordTerms(
      "What is the ceramic bandpass filter?",
    ),
    ["ceramic", "bandpass", "filter"],
  );

  assert.deepEqual(
    extractKeywordTerms(
      "Bạn có thể giải thích bộ lọc gốm 5 GHz này không?",
    ),
    ["bộ", "lọc", "gốm", "5", "GHz"],
    "Multilingual question words must not dilute technical keyword retrieval",
  );

  assert.equal(
    buildStrictKeywordMatchQuery(
      "What is the ceramic bandpass filter?",
    ),
    '"ceramic" AND "bandpass" AND "filter"',
    "Short technical queries should get a precision-oriented AND branch",
  );

  assert.equal(
    buildKeywordMatchQuery("***"),
    null,
  );

  const fused = fuseHybridRanks(
    [
      { id: "semantic-only", score: 0.98 },
      { id: "both", score: 0.9 },
      { id: "both", score: 0.1 },
    ],
    [
      { id: "both", score: -8.5 },
      { id: "keyword-only", score: -7.2 },
    ],
    [
      { id: "both", score: 2.4 },
      { id: "graph-only", score: 1.2 },
    ],
  );

  assert.equal(
    fused[0]?.chunkId,
    "both",
  );

  assert.equal(fused[0]?.vectorRank, 2);
  assert.equal(fused[0]?.keywordRank, 1);
  assert.equal(fused[0]?.graphRank, 1);

  assert.equal(
    fused.find(
      (candidate) =>
        candidate.chunkId === "semantic-only",
    )?.score,
    1 / (HYBRID_RRF_K + 1),
  );

  assert.equal(
    fused.length,
    4,
    "Duplicate branch IDs must not create duplicate candidates",
  );

  assert.equal(
    normalizeGraphTerm("Bộ lọc Gốm / SIW"),
    "bo loc gom siw",
  );

  const graphEntities = extractGraphEntities(
    "So sánh bộ lọc thông dải SIW 3.6 GHz và bộ lọc gốm.",
  ).map((entity) => entity.canonicalName);

  assert.ok(graphEntities.includes("bandpass filter"));
  assert.ok(graphEntities.includes("substrate integrated waveguide"));
  assert.ok(graphEntities.includes("ceramic filter"));
  assert.ok(graphEntities.includes("3.6 ghz"));

  const reranked = rerankHybridCandidates(
    "What is a ceramic bandpass filter?",
    fused,
    new Map([
      [
        "semantic-only",
        {
          title: "General microwave technology",
          heading: null,
          body: "Overview of radio systems.",
        },
      ],
      [
        "both",
        {
          title: "Ceramic bandpass filters",
          heading: "Ceramic filter design",
          body: "A ceramic bandpass filter selects a frequency band.",
        },
      ],
      [
        "keyword-only",
        {
          title: "Filter catalogue",
          heading: null,
          body: "Bandpass products are listed here.",
        },
      ],
    ]),
  );

  assert.equal(reranked[0]?.chunkId, "both");
  assert.ok(
    (reranked[0]?.rerankScore ?? 0) >
      (reranked[0]?.score ?? 0),
    "Direct title and heading matches should receive a rerank boost",
  );

  assert.ok(
    (reranked[0]?.lexicalCoverage ?? 0) > 0.5,
    "Reranking must expose strong lexical evidence coverage",
  );

  const chunk = (overrides = {}) => ({
    chunkId: "chunk",
    collection: "products",
    entryId: "entry",
    title: "Ceramic filter",
    heading: "Performance",
    text: "The filter operates at 5 GHz. It has a compact ceramic structure.",
    url: "https://example.com/products/filter/",
    sourceRevisionId: "revision",
    chunkIndex: 0,
    score: 0.05,
    rrfScore: 0.03,
    lexicalCoverage: 0.8,
    vectorRank: 1,
    keywordRank: 1,
    graphRank: 1,
    vectorScore: 0.9,
    keywordScore: -8,
    graphScore: 1,
    ...overrides,
  });

  const evidence = selectEvidenceContexts(
    "Compare the ceramic filters",
    [
      chunk({
        chunkId: "a-2",
        chunkIndex: 2,
        text: "Later evidence for filter A.",
      }),
      chunk({
        chunkId: "a-1",
        chunkIndex: 1,
        score: 0.049,
        text: "Earlier evidence for filter A.",
      }),
      chunk({
        chunkId: "b-1",
        entryId: "entry-b",
        title: "SIW filter",
        url: "https://example.com/products/siw/",
        text: "Evidence for filter B.",
        score: 0.045,
        vectorRank: 2,
        keywordRank: 2,
      }),
      chunk({
        chunkId: "external",
        url: "https://invalid.example/products/filter/",
        text: "Untrusted external evidence.",
      }),
    ],
    { origin: "https://example.com" },
  );

  assert.equal(evidence.diagnostics.answerMode, "comparison");
  assert.equal(evidence.sources.length, 2);
  assert.equal(evidence.diagnostics.selectedChunks, 3);
  assert.ok(
    evidence.contexts[0].evidence.indexOf("Earlier") <
      evidence.contexts[0].evidence.indexOf("Later"),
    "Evidence chunks from one source must be restored to document order",
  );
  assert.equal(
    evidence.diagnostics.droppedInvalidSource,
    1,
    "Cross-origin evidence must be rejected",
  );

  const graphEvidence = selectEvidenceContexts(
    "What is the relationship between SIW and ceramic filters?",
    [
      chunk({
        chunkId: "graph-only",
        entryId: "entry-graph",
        title: "SIW and ceramic filters",
        url: "https://example.com/products/graph-filter/",
        vectorRank: null,
        keywordRank: null,
        graphRank: 3,
        vectorScore: null,
        keywordScore: null,
        graphScore: 0.75,
      }),
    ],
    { origin: "https://example.com" },
  );

  assert.equal(
    graphEvidence.diagnostics.selectedChunks,
    1,
    "A top graph result must remain eligible as grounded evidence",
  );

  assert.equal(
    detectAnswerMode("Calculate the power loss from 1.1 dB insertion loss"),
    "calculation",
  );
}

async function validateGraphIndexing() {
  const captured = [];

  const db = {
    prepare(sql) {
      return {
        bind(...values) {
          const statement = { sql, values };
          captured.push(statement);
          return statement;
        },
      };
    },
    async batch(statements) {
      assert.equal(statements.length, captured.length);
      for (const statement of statements) {
        const placeholders = statement.sql.match(/\?/g)?.length ?? 0;
        assert.equal(
          placeholders,
          statement.values.length,
          "Every generated graph SQL placeholder must have one bound value",
        );
      }
      return [];
    },
  };

  const result = await indexChatbotGraphChunk(db, {
    chunkId: "chunk-graph-test",
    collection: "products",
    entryId: "product-1",
    locale: "en",
    title: "3.6 GHz ceramic SIW bandpass filter",
    heading: "Insertion loss",
    body: "The SIW ceramic filter has 1.1 dB insertion loss at 3.6 GHz.",
    sourceRevisionId: "revision-1",
  });

  assert.ok(result.entities >= 4);
  assert.ok(result.relations >= result.entities);
  assert.ok(
    captured.some((statement) =>
      /INSERT INTO chatbot_graph_nodes/i.test(statement.sql),
    ),
  );
  assert.ok(
    captured.some((statement) =>
      /INSERT INTO chatbot_graph_edges/i.test(statement.sql) &&
      statement.values.includes("co_occurs"),
    ),
  );
}

function usageSample(overrides = {}) {
  return {
    id: 1,
    questionId: "question-a",
    model: "model-a",
    provider: "provider-a",
    locale: "en",
    promptTokens: 100,
    completionTokens: 50,
    totalTokens: 150,
    usageComplete: true,
    durationMs: 1_000,
    status: "success",
    finishReason: "stop",
    attemptCount: 1,
    timedOut: false,
    truncated: false,
    sourceCount: 3,
    createdAt: "2026-11-27 00:00:00",
    ...overrides,
  };
}

function validateUsageStatistics() {
  const first = [
    usageSample(),
    usageSample({
      id: 2,
      questionId: "question-b",
      promptTokens: 200,
      completionTokens: 100,
      totalTokens: 300,
      durationMs: 2_000,
    }),
  ];
  const second = [
    usageSample({
      id: 3,
      questionId: "question-a",
      model: "model-b",
    }),
    usageSample({
      id: 4,
      questionId: "question-c",
      model: "model-b",
      promptTokens: null,
      completionTokens: null,
      totalTokens: null,
      usageComplete: false,
      status: "fallback",
      timedOut: true,
    }),
  ];

  const summary = summarizeChatbotUsage(
    "model-a",
    first,
  );

  assert.equal(summary.samples, 2);
  assert.equal(summary.completeUsageSamples, 2);
  assert.equal(summary.promptTokens, 300);
  assert.equal(summary.completionTokens, 150);
  assert.equal(summary.totalTokens, 450);
  assert.equal(summary.averageTotalTokens, 225);
  assert.equal(summary.averageDurationMs, 1_500);

  const incomplete = summarizeChatbotUsage(
    "model-b",
    second,
  );
  assert.equal(incomplete.completeUsageSamples, 1);
  assert.equal(incomplete.fallbackSamples, 1);
  assert.equal(incomplete.timeoutSamples, 1);
  assert.equal(
    sharedQuestionCount(first, second),
    1,
    "Model comparison must pair identical hashed questions",
  );
}

/**
 * Test 6: Exact count intent detection and deterministic answers.
 */
function validateStructuredQuestions() {
  assert.equal(
    detectQuestionLanguage(
      "Bạn có thể giải thích sản phẩm này không?",
      "en",
    ),
    "vi",
  );

  assert.equal(
    detectQuestionLanguage(
      "Was ist der keramische Bandpassfilter?",
      "en",
    ),
    "de",
  );

  assert.equal(
    detectQuestionLanguage(
      "Who is Dr. Senad Bulja?",
      "de",
    ),
    "en",
  );

  const posts = detectPublishedCountQuestion(
    "How many posts are published on the website?",
  );

  assert.deepEqual(posts, {
    kind: "published-count",
    collections: ["posts"],
    responseLanguage: "en",
    includesAllCollections: false,
  });

  const all = detectPublishedCountQuestion(
    "What is the total number of all published content items?",
  );

  assert.equal(all?.collections.length, 4);
  assert.equal(all?.includesAllCollections, true);

  assert.equal(
    detectPublishedCountQuestion(
      "What is the number of poles in this filter?",
    ),
    null,
    "Scientific quantities must not be mistaken for CMS collection counts",
  );

  const spanish = detectPublishedCountQuestion(
    "¿Cuántos productos y servicios hay publicados?",
    "es",
  );

  assert.deepEqual(spanish?.collections, [
    "products",
    "services",
  ]);
  assert.equal(spanish?.responseLanguage, "es");

  assert.deepEqual(
    detectPublishedCountQuestion(
      "現在、製品はいくつありますか？",
      "ja",
    )?.collections,
    ["products"],
  );

  assert.deepEqual(
    detectPublishedCountQuestion(
      "网站有多少篇文章？",
      "zh",
    )?.collections,
    ["posts"],
  );

  const answer = formatPublishedCountAnswer(
    posts,
    [{ collection: "posts", count: 105 }],
  );

  assert.equal(
    answer.answer,
    "The website currently has 105 posts published in the English content version.",
  );
  assert.equal(answer.total, 105);

  const frenchAnswer = formatPublishedCountAnswer(
    { ...posts, responseLanguage: "fr" },
    [{ collection: "posts", count: 105 }],
    "fr",
  );

  assert.equal(
    frenchAnswer.answer,
    "Le site compte actuellement 105 articles publiés dans la version de contenu en français.",
  );

  const vietnameseIntent = detectPublishedCountQuestion(
    "Website có bao nhiêu sản phẩm đã xuất bản?",
    detectQuestionLanguage(
      "Website có bao nhiêu sản phẩm đã xuất bản?",
      "en",
    ),
  );

  assert.equal(vietnameseIntent?.responseLanguage, "vi");
  assert.deepEqual(vietnameseIntent?.collections, ["products"]);

  const vietnameseAnswer = formatPublishedCountAnswer(
    vietnameseIntent,
    [{ collection: "products", count: 12 }],
    "en",
  );

  assert.equal(
    vietnameseAnswer.answer,
    "Website hiện có 12 sản phẩm được xuất bản trong phiên bản nội dung tiếng Anh.",
  );
  assert.equal(vietnameseAnswer.locale, "en");
  assert.equal(vietnameseAnswer.responseLanguage, "vi");

  const germanIntent = detectPublishedCountQuestion(
    "Wie viele Produkte sind veröffentlicht?",
    detectQuestionLanguage(
      "Wie viele Produkte sind veröffentlicht?",
      "en",
    ),
  );

  const germanAnswer = formatPublishedCountAnswer(
    germanIntent,
    [{ collection: "products", count: 12 }],
    "en",
  );

  assert.equal(
    germanAnswer.answer,
    "Die Website enthält derzeit 12 Produkte in der Inhaltsversion „Englisch“.",
  );
}

/**
 * Test 5: Check deployed API without a token.
 *
 * Expected:
 * HTTP 401 = API exists and requires authentication.
 *
 * No synchronization will occur.
 */
async function checkEndpoint(site, name) {
  const response = await fetch(
    new URL(
      `/api/internal/chatbot/${name}`,
      site,
    ),
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
      },
      body: JSON.stringify({
        collection: "posts",
        dryRun: true,
      }),
      redirect: "manual",
      signal: AbortSignal.timeout(10_000),
    },
  );

  if (response.status === 401) {
    console.log(
      `PASS ${name} endpoint: 401 Unauthorized (route exists; token required)`,
    );

    return;
  }

  if (response.status === 404) {
    throw new Error(
      `${name}: HTTP 404 — route not deployed or URL/Worker incorrect`,
    );
  }

  if (response.status === 503) {
    throw new Error(
      `${name}: HTTP 503 — route exists but CHATBOT_SYNC_TOKEN may be missing`,
    );
  }

  if (
    response.status >= 300 &&
    response.status < 400
  ) {
    throw new Error(
      `${name}: HTTP ${response.status} — unexpected redirect`,
    );
  }

  throw new Error(
    `${name}: unexpected HTTP ${response.status}; expected 401 without a token`,
  );
}

/**
 * Main verification.
 */
async function main() {
  const args = process.argv.slice(2);

  if (
    args.length !== 0 &&
    (
      args.length !== 2 ||
      args[0] !== "--url"
    )
  ) {
    throw new Error(
      "Usage: node --experimental-strip-types scripts/verify-chatbot.mjs [--url https://YOUR-WORKER]",
    );
  }

  step(
    "required files and Cloudflare bindings",
    validateFiles,
  );

  step(
    "Portable Text, MathML, table, references and chunking",
    validateTextPipeline,
  );

  step(
    "internal Bearer token validation",
    validateAuth,
  );

  step(
    "safe FTS5, graph entity extraction and weighted RRF fusion",
    validateHybridRetrieval,
  );

  await asyncStep(
    "bounded D1 graph indexing statements",
    validateGraphIndexing,
  );

  step(
    "privacy-preserving model token statistics",
    validateUsageStatistics,
  );

  step(
    "structured published-count questions",
    validateStructuredQuestions,
  );

  /**
   * Optional deployed endpoint checks.
   */
  if (args.length) {
    const site = new URL(args[1]);

    const isLocal = [
      "localhost",
      "127.0.0.1",
    ].includes(site.hostname);

    assert.ok(
      site.protocol === "https:" ||
        (isLocal && site.protocol === "http:"),
      "HTTPS required",
    );

    assert.equal(
      site.pathname,
      "/",
      "Use site origin only",
    );

    assert.ok(
      !site.username &&
        !site.password &&
        !site.search &&
        !site.hash,
      "Invalid URL",
    );

    await checkEndpoint(
      site.origin,
      "sync",
    );

    await checkEndpoint(
      site.origin,
      "search",
    );
  }

  console.log(
    "Preflight complete: no provider calls and no database writes.",
  );
}

/**
 * Error handling.
 */
main().catch((error) => {
  console.error(
    "FAIL:",
    error instanceof Error
      ? error.message
      : "unknown error",
  );

  process.exitCode = 1;
});
