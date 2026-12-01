/**
 * Production benchmark for the protected DrBulja RAG endpoint.
 *
 * The runner installs a random, short-lived CHATBOT_EVAL_TOKEN, sends the
 * same questions to both generation models, writes raw JSON results, and
 * removes the temporary secret in a finally block. The normal public chatbot
 * remains on DEFAULT_CHAT_MODEL and never accepts a browser-selected model.
 */

import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const WRANGLER_CLI = require.resolve("wrangler");
const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const DEFAULT_QUESTIONS = path.join(
  ROOT,
  "benchmarks/drbulja-chatbot-30-questions.json",
);
const DEFAULT_OUTPUT = path.join(
  ROOT,
  "reports/drbulja-chatbot-benchmark-gpt4o-vs-gpt6-luna-raw.json",
);
const MODELS = [
  "gpt-4o-mini",
  "gpt-6-luna",
];
const EXPECTED_RESULT_COUNT = MODELS.length * 30;

function usage() {
  console.log(`
DrBulja two-model chatbot benchmark

Usage:
  node scripts/chatbot-model-benchmark.mjs [options]

Options:
  --url <origin>         Production Worker origin
  --questions <file>    JSON question list
  --output <file>       Raw JSON result path
  --concurrency <1-4>   Concurrent independent questions (default: 2)
  --help                Show help
`);
}

function parseArguments(argv) {
  const options = {
    url: "https://drbulja.chungg02.workers.dev",
    questions: DEFAULT_QUESTIONS,
    output: DEFAULT_OUTPUT,
    concurrency: 2,
  };
  const keys = new Set([
    "url",
    "questions",
    "output",
    "concurrency",
  ]);

  for (let index = 0; index < argv.length; index++) {
    const argument = argv[index];
    if (argument === "--help" || argument === "-h") return null;
    if (!argument.startsWith("--")) {
      throw new Error(`Unknown argument: ${argument}`);
    }

    const equals = argument.indexOf("=");
    const key = argument.slice(2, equals === -1 ? undefined : equals);
    if (!keys.has(key)) throw new Error(`Unknown option: --${key}`);
    const value = equals === -1
      ? argv[++index]
      : argument.slice(equals + 1);
    if (!value || value.startsWith("--")) {
      throw new Error(`Missing value for --${key}`);
    }
    options[key] = value;
  }

  const origin = new URL(options.url);
  if (
    origin.protocol !== "https:" ||
    origin.pathname !== "/" ||
    origin.search ||
    origin.hash ||
    origin.username ||
    origin.password
  ) {
    throw new Error("--url must be an HTTPS origin");
  }
  options.url = origin.origin;
  options.concurrency = Number(options.concurrency);
  if (
    !Number.isSafeInteger(options.concurrency) ||
    options.concurrency < 1 ||
    options.concurrency > 4
  ) {
    throw new Error("--concurrency must be an integer between 1 and 4");
  }
  options.questions = path.resolve(options.questions);
  options.output = path.resolve(options.output);
  return options;
}

function runWrangler(args, input = undefined) {
  const result = spawnSync(
    process.execPath,
    [WRANGLER_CLI, ...args],
    {
      cwd: ROOT,
      encoding: "utf8",
      input,
      maxBuffer: 10 * 1024 * 1024,
      windowsHide: true,
    },
  );

  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(
      result.stderr?.trim() ||
      result.stdout?.trim() ||
      `Wrangler exited with ${result.status}`,
    );
  }
}

function installTemporaryToken(token) {
  runWrangler(
    ["secret", "put", "CHATBOT_EVAL_TOKEN", "--name", "drbulja"],
    `${token}\n`,
  );
}

function deleteTemporaryToken() {
  runWrangler(
    ["secret", "delete", "CHATBOT_EVAL_TOKEN", "--name", "drbulja"],
    "y\n",
  );
}

function readQuestions(filename) {
  const parsed = JSON.parse(readFileSync(filename, "utf8"));
  if (!Array.isArray(parsed) || parsed.length !== 30) {
    throw new Error("Question file must contain exactly 30 entries");
  }

  for (let index = 0; index < parsed.length; index++) {
    const item = parsed[index];
    if (
      !item ||
      item.number !== index + 1 ||
      typeof item.question !== "string" ||
      item.question.trim().length < 3 ||
      item.question.length > 1_000
    ) {
      throw new Error(`Invalid question entry at index ${index}`);
    }
  }

  return parsed;
}

function persist(output, questions, results, startedAt) {
  mkdirSync(path.dirname(output), { recursive: true });
  writeFileSync(
    output,
    `${JSON.stringify({
      benchmark: "DrBulja 30-question GPT-4o mini vs GPT-6 Luna RAG benchmark",
      startedAt,
      updatedAt: new Date().toISOString(),
      models: MODELS,
      questionCount: questions.length,
      results: [...results].sort((left, right) =>
        MODELS.indexOf(left.model) - MODELS.indexOf(right.model) ||
        left.number - right.number
      ),
    }, null, 2)}\n`,
    "utf8",
  );
}

function upsertResult(results, result) {
  const index = results.findIndex((existing) =>
    existing.model === result.model &&
    existing.number === result.number
  );

  if (index === -1) {
    results.push(result);
  } else {
    results[index] = result;
  }
}

function successfulResult(results, model, number) {
  return results.find((result) =>
    result.model === model &&
    result.number === number &&
    result.ok === true
  );
}

function checkpointResults(output) {
  if (!existsSync(output)) return [];

  try {
    const checkpoint = JSON.parse(readFileSync(output, "utf8"));
    return Array.isArray(checkpoint.results)
      ? checkpoint.results.filter((result) =>
          MODELS.includes(result?.model) &&
          Number.isSafeInteger(result?.number) &&
          result.number >= 1 &&
          result.number <= 30
        )
      : [];
  } catch {
    return [];
  }
}

async function askQuestion({
  origin,
  token,
  model,
  item,
  history,
}) {
  const started = performance.now();
  let response;

  try {
    response = await fetch(
      new URL("/api/internal/chatbot/answer", origin),
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          question: item.question,
          locale: "en",
          history,
          model,
        }),
        signal: AbortSignal.timeout(70_000),
      },
    );
  } catch (error) {
    return {
      number: item.number,
      question: item.question,
      model,
      ok: false,
      httpStatus: null,
      wallDurationMs: Math.round(performance.now() - started),
      error: error instanceof Error ? error.name : "unknown",
      answer: "",
      sources: [],
      generation: null,
    };
  }

  let payload;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  return {
    number: item.number,
    question: item.question,
    model,
    ok: response.ok && typeof payload?.answer === "string",
    httpStatus: response.status,
    wallDurationMs: Math.round(performance.now() - started),
    error:
      typeof payload?.error === "string"
        ? payload.error
        : response.ok
          ? null
          : `HTTP ${response.status}`,
    answer: typeof payload?.answer === "string" ? payload.answer : "",
    responseLanguage:
      typeof payload?.responseLanguage === "string"
        ? payload.responseLanguage
        : null,
    responseModel:
      typeof payload?.model === "string" ? payload.model : null,
    sources: Array.isArray(payload?.sources) ? payload.sources : [],
    retrieval:
      payload?.retrieval && typeof payload.retrieval === "object"
        ? payload.retrieval
        : null,
    generation:
      payload?.generation && typeof payload.generation === "object"
        ? payload.generation
        : null,
    degraded: payload?.degraded === true,
  };
}

async function runPool(items, concurrency, task) {
  const queue = [...items];
  const output = [];
  const workers = Array.from(
    { length: Math.min(concurrency, queue.length) },
    async () => {
      while (queue.length > 0) {
        const item = queue.shift();
        output.push(await task(item));
      }
    },
  );
  await Promise.all(workers);
  return output;
}

async function benchmarkModel(
  model,
  questions,
  options,
  token,
  allResults,
  startedAt,
) {
  const independent = questions.filter((item) =>
    item.number <= 28 &&
    !successfulResult(allResults, model, item.number)
  );
  const firstResults = await runPool(
    independent,
    options.concurrency,
    async (item) => {
      const result = await askQuestion({
        origin: options.url,
        token,
        model,
        item,
        history: [],
      });
      console.log(
        `${model} ${item.number}/30: ${result.ok ? "OK" : "FAIL"}`,
      );
      upsertResult(allResults, result);
      persist(options.output, questions, allResults, startedAt);
      return result;
    },
  );

  // Questions 29 and 30 are deliberately sequential: Q30 refers to the
  // previous answer, and each model receives only its own conversation.
  const q29 = questions.find((item) => item.number === 29);
  const q30 = questions.find((item) => item.number === 30);
  let r29 = successfulResult(allResults, model, 29);
  if (!r29) {
    r29 = await askQuestion({
      origin: options.url,
      token,
      model,
      item: q29,
      history: [],
    });
    upsertResult(allResults, r29);
    persist(options.output, questions, allResults, startedAt);
    console.log(`${model} 29/30: ${r29.ok ? "OK" : "FAIL"}`);
  } else {
    console.log(`${model} 29/30: SKIP (checkpoint)`);
  }

  let r30 = successfulResult(allResults, model, 30);
  if (!r30) {
    r30 = await askQuestion({
      origin: options.url,
      token,
      model,
      item: q30,
      history: [
        { role: "user", content: q29.question.slice(0, 1_200) },
        {
          role: "assistant",
          content: (r29.answer || "No answer was returned.").slice(0, 1_200),
        },
      ],
    });
    upsertResult(allResults, r30);
    persist(options.output, questions, allResults, startedAt);
    console.log(`${model} 30/30: ${r30.ok ? "OK" : "FAIL"}`);
  } else {
    console.log(`${model} 30/30: SKIP (checkpoint)`);
  }

  return [...firstResults, r29, r30];
}

async function main() {
  const options = parseArguments(process.argv.slice(2));
  if (!options) {
    usage();
    return;
  }

  const questions = readQuestions(options.questions);
  const token = `benchmark_${randomBytes(48).toString("base64url")}`;
  const results = checkpointResults(options.output);
  const startedAt = new Date().toISOString();
  let tokenInstalled = false;

  try {
    const completed = results.filter((result) => result.ok).length;
    console.log(
      `Installing temporary benchmark credential (resuming ${completed}/${EXPECTED_RESULT_COUNT} successful results)...`,
    );
    installTemporaryToken(token);
    tokenInstalled = true;
    await new Promise((resolve) => setTimeout(resolve, 3_000));

    for (const model of MODELS) {
      console.log(`Benchmarking ${model}...`);
      await benchmarkModel(
        model,
        questions,
        options,
        token,
        results,
        startedAt,
      );
    }
  } finally {
    persist(options.output, questions, results, startedAt);
    if (tokenInstalled) {
      console.log("Removing temporary benchmark credential...");
      try {
        deleteTemporaryToken();
      } catch (error) {
        console.warn(
          "WARNING: temporary benchmark credential cleanup failed:",
          error instanceof Error ? error.message : "unknown error",
        );
      }
    }
  }

  const failures = results.filter((result) => !result.ok);
  console.log(
    `Benchmark complete: ${results.length - failures.length}/${results.length} successful.`,
  );
  console.log(`Raw results: ${options.output}`);
  if (failures.length > 0) process.exitCode = 2;
}

main().catch((error) => {
  console.error(
    "FAIL:",
    error instanceof Error ? error.message : "Unknown error",
  );
  process.exitCode = 1;
});
