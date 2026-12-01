/**
 * Read-only model usage comparison for the DrBulja production D1 database.
 *
 * The database contains no raw questions or answers. question_hash is shown
 * as a short identifier only so repeated test questions can be paired.
 */

import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";

import {
  sharedQuestionCount,
  summarizeChatbotUsage,
} from "../src/queries/chatbot/usage.ts";

const DATABASE = "drbulja";
const require = createRequire(import.meta.url);
const WRANGLER_CLI = require.resolve("wrangler");

function printUsage() {
  console.log(`
DrBulja chatbot model usage report

Usage:
  pnpm chatbot:usage-report -- --remote [options]

Options:
  --remote          Read the production D1 database
  --local           Read the local D1 database
  --model <id>      Include a model; repeat for two or more models
  --limit <1-100>   Latest samples per model (default: 10)
  --json            Print the full JSON report
  --help            Show this help

Examples:
  pnpm chatbot:usage-report -- --remote
  pnpm chatbot:usage-report -- --remote --model gpt-4o-mini --model @cf/deepseek-ai/deepseek-v4.1-flash-1017
`);
}

function parseArguments(argv) {
  const options = {
    target: "",
    models: [],
    limit: 10,
    json: false,
  };

  for (let index = 0; index < argv.length; index++) {
    const argument = argv[index];

    if (argument === "--help" || argument === "-h") {
      return null;
    }

    if (argument === "--remote" || argument === "--local") {
      if (options.target) {
        throw new Error("Choose either --remote or --local, not both");
      }
      options.target = argument;
      continue;
    }

    if (argument === "--json") {
      options.json = true;
      continue;
    }

    if (argument === "--model" || argument.startsWith("--model=")) {
      const value = argument.includes("=")
        ? argument.slice(argument.indexOf("=") + 1)
        : argv[++index];

      if (!value || value.startsWith("--") || value.length > 200) {
        throw new Error("--model requires a model ID of at most 200 characters");
      }

      options.models.push(value);
      continue;
    }

    if (argument === "--limit" || argument.startsWith("--limit=")) {
      const value = argument.includes("=")
        ? argument.slice(argument.indexOf("=") + 1)
        : argv[++index];

      if (!/^[0-9]+$/.test(value ?? "")) {
        throw new Error("--limit must be an integer");
      }

      options.limit = Number(value);
      if (options.limit < 1 || options.limit > 100) {
        throw new Error("--limit must be between 1 and 100");
      }
      continue;
    }

    throw new Error(`Unknown argument: ${argument}`);
  }

  if (!options.target) {
    throw new Error("Choose --remote or --local explicitly");
  }

  if (options.models.length > 5) {
    throw new Error("At most five models can be compared at once");
  }

  return options;
}

function sqlLiteral(value) {
  return `'${value.replaceAll("'", "''")}'`;
}

function querySql(options) {
  const filter = options.models.length > 0
    ? `WHERE model IN (${options.models.map(sqlLiteral).join(", ")})`
    : "";

  return `
    WITH ranked AS (
      SELECT
        id,
        question_hash,
        model,
        provider,
        locale,
        prompt_tokens,
        completion_tokens,
        total_tokens,
        usage_complete,
        duration_ms,
        status,
        finish_reason,
        attempt_count,
        timed_out,
        truncated,
        source_count,
        created_at,
        ROW_NUMBER() OVER (
          PARTITION BY model
          ORDER BY id DESC
        ) AS sample_rank
      FROM chatbot_model_usage
      ${filter}
    )
    SELECT *
    FROM ranked
    WHERE sample_rank <= ${options.limit}
    ORDER BY id DESC
  `;
}

function runWrangler(sql, target) {
  const result = spawnSync(
    process.execPath,
    [
      WRANGLER_CLI,
      "d1",
      "execute",
      DATABASE,
      target,
      "--command",
      sql,
      "--json",
    ],
    {
      encoding: "utf8",
      maxBuffer: 10 * 1024 * 1024,
      windowsHide: true,
    },
  );

  if (result.error) {
    throw result.error;
  }

  if (result.status !== 0) {
    throw new Error(
      result.stderr?.trim() ||
      result.stdout?.trim() ||
      "Wrangler query failed",
    );
  }

  const payload = JSON.parse(result.stdout);
  const execution = Array.isArray(payload) ? payload[0] : payload;

  if (!execution?.success || !Array.isArray(execution.results)) {
    throw new Error("D1 returned an invalid report payload");
  }

  return execution.results;
}

function nullableNumber(value) {
  return typeof value === "number" ? value : null;
}

function toSample(row) {
  return {
    id: Number(row.id),
    questionId: String(row.question_hash).slice(0, 16),
    model: String(row.model),
    provider: String(row.provider),
    locale: String(row.locale),
    promptTokens: nullableNumber(row.prompt_tokens),
    completionTokens: nullableNumber(row.completion_tokens),
    totalTokens: nullableNumber(row.total_tokens),
    usageComplete: row.usage_complete === 1,
    durationMs: Number(row.duration_ms),
    status: row.status,
    finishReason:
      typeof row.finish_reason === "string" ? row.finish_reason : null,
    attemptCount: Number(row.attempt_count),
    timedOut: row.timed_out === 1,
    truncated: row.truncated === 1,
    sourceCount: Number(row.source_count),
    createdAt: String(row.created_at),
  };
}

function buildReport(rows, options) {
  const samples = rows.map(toSample);
  const latestModelOrder = [
    ...new Set(samples.map((sample) => sample.model)),
  ];
  const selectedModels = options.models.length > 0
    ? options.models
    : latestModelOrder.slice(0, 2);
  const summaries = selectedModels.map((model) =>
    summarizeChatbotUsage(
      model,
      samples.filter((sample) => sample.model === model),
    )
  );
  const hasCompleteTokenComparison = summaries.length >= 2 &&
    summaries.slice(0, 2).every((summary) =>
      summary.samples > 0 &&
      summary.completeUsageSamples === summary.samples
    );
  const comparison = summaries.length >= 2
    ? {
        firstModel: summaries[0].model,
        secondModel: summaries[1].model,
        sharedQuestions: sharedQuestionCount(
          summaries[0].samplesDetail,
          summaries[1].samplesDetail,
        ),
        totalTokenDifference: hasCompleteTokenComparison
          ? summaries[1].totalTokens - summaries[0].totalTokens
          : null,
        averageLatencyDifferenceMs:
          summaries[0].averageDurationMs === null ||
          summaries[1].averageDurationMs === null
            ? null
            : Math.round(
                (summaries[1].averageDurationMs -
                  summaries[0].averageDurationMs) * 100,
              ) / 100,
      }
    : null;

  return {
    generatedAt: new Date().toISOString(),
    target: options.target.slice(2),
    limitPerModel: options.limit,
    summaries,
    comparison,
    notes: [
      "Token totals are answer-generation tokens reported by each provider; Gemini embedding usage is excluded.",
      "A timed-out provider request can be billable without returning usage, so usageComplete identifies fully observed samples.",
      "questionId is a shortened SHA-256 hash; no raw question or answer text is stored.",
    ],
  };
}

function printTable(report) {
  console.table(report.summaries.map((summary) => ({
    model: summary.model,
    samples: summary.samples,
    complete: summary.completeUsageSamples,
    input: summary.promptTokens,
    output: summary.completionTokens,
    total: summary.totalTokens,
    avgTotal: summary.averageTotalTokens,
    avgMs: summary.averageDurationMs,
    fallback: summary.fallbackSamples,
    timeout: summary.timeoutSamples,
  })));

  if (report.comparison) {
    console.log(`Same test questions: ${report.comparison.sharedQuestions}/${report.limitPerModel}`);
    console.log(
      report.comparison.totalTokenDifference === null
        ? "Total-token difference: unavailable because at least one sample has incomplete provider usage"
        : `Total-token difference (second - first): ${report.comparison.totalTokenDifference}`,
    );
    console.log(`Average-latency difference (second - first): ${report.comparison.averageLatencyDifferenceMs} ms`);
  }

  for (const note of report.notes) {
    console.log(`- ${note}`);
  }
}

function main() {
  const options = parseArguments(process.argv.slice(2));
  if (!options) {
    printUsage();
    return;
  }

  const rows = runWrangler(querySql(options), options.target);
  const report = buildReport(rows, options);

  if (options.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    printTable(report);
  }
}

try {
  main();
} catch (error) {
  console.error(
    "FAIL:",
    error instanceof Error ? error.message : "Unknown error",
  );
  process.exitCode = 1;
}
