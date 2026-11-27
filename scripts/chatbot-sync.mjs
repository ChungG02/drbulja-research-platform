/**
 * DrBulja AI Chatbot — Manual Indexing CLI
 *
 * EmDash Published Content
 * -> Portable Text
 * -> Gemini Embedding
 * -> Cloudflare Vectorize + D1 FTS5
 *
 * Requirements:
 * - Node.js 20+
 * - Deployed internal chatbot sync API
 * - CHATBOT_SYNC_TOKEN environment variable
 *
 * Default: DRY RUN (no database writes)
 */

const COLLECTIONS = [
  "pages",
  "posts",
  "products",
  "services",
];

const LOCALES = ["en", "fr", "de", "es", "ja", "ko", "zh"];

const ENDPOINT = "/api/internal/chatbot/sync";

/**
 * CLI instructions.
 */
function usage() {
  console.log(`
DrBulja Chatbot Indexing CLI

Usage:
  node scripts/chatbot-sync.mjs --url https://YOUR-WORKER --collection posts

Options:
  --url           Website origin (required)
  --collection    pages | posts | products | services | all
  --locale        en | fr | de | es | ja | ko | zh (default: en)
  --max-entries   Articles per collection (default: 1)
  --chunk-limit   Chunks per request, 1-4 (default: 2)
  --after-id      Resume after a completed entry
  --apply         Enable real indexing
  --help          Show instructions

Default behavior:
  - Dry-run
  - One article per collection
  - No Gemini requests
  - No D1 or Vectorize writes

Security:
  Set CHATBOT_SYNC_TOKEN as an environment variable.
  Never pass the token through CLI arguments.
`);
}

/**
 * Parse and validate command-line arguments.
 */
function parseArguments(argv) {
  const options = {
    url: "",
    collection: "all",
    locale: "en",
    maxEntries: 1,
    chunkLimit: 2,
    afterId: "",
    apply: false,
  };

  const validNames = new Set([
    "url",
    "collection",
    "locale",
    "max-entries",
    "chunk-limit",
    "after-id",
  ]);

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];

    if (arg === "--help" || arg === "-h") {
      return null;
    }

    if (arg === "--apply") {
      options.apply = true;
      continue;
    }

    if (!arg.startsWith("--")) {
      throw new Error(`Unknown argument: ${arg}`);
    }

    const equal = arg.indexOf("=");

    const name = arg.slice(
      2,
      equal === -1 ? undefined : equal,
    );

    if (!validNames.has(name)) {
      throw new Error(`Unknown option: --${name}`);
    }

    const value =
      equal === -1
        ? argv[++i]
        : arg.slice(equal + 1);

    if (!value || value.startsWith("--")) {
      throw new Error(`Missing value for --${name}`);
    }

    const property =
      {
        "max-entries": "maxEntries",
        "chunk-limit": "chunkLimit",
        "after-id": "afterId",
      }[name] ?? name;

    options[property] = value;
  }

  for (const [field, min, max] of [
    ["maxEntries", 1, 50],
    ["chunkLimit", 1, 4],
  ]) {
    const str = String(options[field]);

    if (!/^[0-9]+$/.test(str)) {
      throw new Error(
        `${field} must be an integer`,
      );
    }

    const value = Number(str);

    if (
      !Number.isSafeInteger(value) ||
      value < min ||
      value > max
    ) {
      throw new Error(
        `${field} must be between ${min} and ${max}`,
      );
    }

    options[field] = value;
  }

  if (
    options.collection !== "all" &&
    !COLLECTIONS.includes(options.collection)
  ) {
    throw new Error("Invalid collection");
  }

  if (!LOCALES.includes(options.locale)) {
    throw new Error("Invalid locale");
  }

  if (
    options.afterId &&
    (
      options.collection === "all" ||
      !/^[A-Za-z0-9._:-]{1,128}$/.test(
        options.afterId,
      )
    )
  ) {
    throw new Error(
      "--after-id requires one collection and a valid entry ID",
    );
  }

  if (!options.url) {
    throw new Error("--url is required");
  }

  const url = new URL(options.url);

  const isLocal = [
    "localhost",
    "127.0.0.1",
  ].includes(url.hostname);

  if (
    (
      url.protocol !== "https:" &&
      !(isLocal && url.protocol === "http:")
    ) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== "/"
  ) {
    throw new Error(
      "Invalid website origin. HTTPS is required except on localhost.",
    );
  }

  options.url = url.origin;

  return options;
}

/**
 * Call the protected backend API.
 */
async function sendSync(
  origin,
  token,
  requestBody,
) {
  const url = new URL(ENDPOINT, origin);

  let response;

  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(requestBody),
      redirect: "error",
      signal: AbortSignal.timeout(90_000),
    });
  } catch {
    throw new Error(
      "Could not reach the sync API or request timed out",
    );
  }

  let data;

  try {
    data = await response.json();
  } catch {
    throw new Error(
      `Sync API returned HTTP ${response.status} (not JSON)`,
    );
  }

  if (
    !data ||
    typeof data !== "object" ||
    Array.isArray(data)
  ) {
    throw new Error(
      "Sync API returned invalid JSON",
    );
  }

  if (!response.ok) {
    const reason =
      typeof data.error === "string"
        ? data.error
        : typeof data.message === "string"
          ? data.message
          : "Request failed";

    throw new Error(
      `Sync HTTP ${response.status}: ${reason.slice(0, 200)}`,
    );
  }

  return data;
}

/**
 * Sync published entries from one collection.
 *
 * The API returns:
 * - afterId: last completed entry
 * - chunkOffset: position inside current entry
 * - revisionId: expected published revision
 */
async function syncCollection(
  collection,
  options,
  token,
) {
  let afterId = options.afterId;

  let completed = 0;
  let requests = 0;

  let totalUpdated = 0;
  let totalReused = 0;
  let totalRemoved = 0;

  console.log(`\nCollection: ${collection}`);

  while (completed < options.maxEntries) {
    let chunkOffset = 0;
    let expectedRevisionId;

    while (true) {
      requests++;

      if (requests > 250) {
        throw new Error(
          `Safety stop: too many requests. Last completed ID: ${afterId || "(none)"}`,
        );
      }

      const result = await sendSync(
        options.url,
        token,
        {
          action: "sync",
          collection,
          locale: options.locale,
          ...(afterId ? { afterId } : {}),
          chunkOffset,
          chunkLimit: options.chunkLimit,

          ...(expectedRevisionId
            ? { expectedRevisionId }
            : {}),

          dryRun: !options.apply,
        },
      );

      /**
       * No more published entries.
       */
      if (result.done === true) {
        console.log(
          "No more published entries.",
        );

        return {
          completed,
          totalUpdated,
          totalReused,
          totalRemoved,
        };
      }

      if (
        result.validationError ||
        result.conflict
      ) {
        throw new Error(
          result.validationError ??
          result.message ??
          "Indexing conflict",
        );
      }

      if (
        typeof result.entryId !== "string" ||
        typeof result.revisionId !== "string"
      ) {
        throw new Error(
          "API response missing entryId or revisionId",
        );
      }

      totalUpdated += Number(
        result.updated ?? 0,
      );

      totalReused += Number(
        result.reused ?? 0,
      );

      totalRemoved += Number(
        result.removed ?? 0,
      );

      /**
       * Current document completed.
       */
      if (result.finishedEntry === true) {
        if (
          result.afterId !== result.entryId ||
          result.afterId === afterId
        ) {
          throw new Error(
            "API did not advance afterId",
          );
        }

        completed++;
        afterId = result.afterId;

        console.log(
          `[${completed}/${options.maxEntries}] ` +
          `${result.entryId}: ` +
          `${result.totalChunks} chunks completed`,
        );

        break;
      }

      /**
       * Continue the same document.
       */
      if (
        !Number.isInteger(
          result.chunkOffset,
        ) ||
        result.chunkOffset <= chunkOffset
      ) {
        throw new Error(
          "API did not advance chunkOffset",
        );
      }

      chunkOffset = result.chunkOffset;

      expectedRevisionId = result.revisionId;

      console.log(
        `${result.entryId}: ` +
        `${chunkOffset}/${result.totalChunks} chunks`,
      );
    }
  }

  return {
    completed,
    totalUpdated,
    totalReused,
    totalRemoved,
  };
}

/**
 * Application entrypoint.
 */
async function main() {
  const options = parseArguments(
    process.argv.slice(2),
  );

  if (options === null) {
    usage();
    return;
  }

  const token =
    process.env.CHATBOT_SYNC_TOKEN;

  if (
    !token ||
    new TextEncoder().encode(token).length < 32
  ) {
    throw new Error(
      "CHATBOT_SYNC_TOKEN is missing or too short",
    );
  }

  console.log(
    `Mode: ${
      options.apply
        ? "APPLY — real writes"
        : "DRY RUN — no writes"
    }`,
  );

  console.log(`Site: ${options.url}`);
  console.log(`Locale: ${options.locale}`);

  console.log(
    `Limit: ${options.maxEntries} entries per collection`,
  );

  if (options.apply) {
    console.log(
      "WARNING: Gemini, D1 and Vectorize will be modified.",
    );
  }

  const collections =
    options.collection === "all"
      ? COLLECTIONS
      : [options.collection];

  for (const collection of collections) {
    const summary = await syncCollection(
      collection,
      options,
      token,
    );

    console.log(
      `${collection}: ` +
      `${summary.completed} entries completed; ` +
      `${summary.totalUpdated} changed, ` +
      `${summary.totalReused} reused, ` +
      `${summary.totalRemoved} removed`,
    );
  }

  console.log(
    "\nFinished. Vectorize mutations may take time to become searchable.",
  );
}

/**
 * Stop on error without logging secrets.
 */
main().catch((error) => {
  console.error(
    "Stopped:",
    error instanceof Error
      ? error.message
      : "Unknown error",
  );

  process.exitCode = 1;
});
