// Cloudflare Web Analytics (RUM). This module intentionally has no EmDash
// dependency so it can be exercised with a mocked GraphQL transport.

export const GRAPHQL_ENDPOINT = "https://api.cloudflare.com/client/v4/graphql";
const MAX_DAYS = 90;
const ONE_DAY = 86_400_000;

export const DASHBOARD_QUERY = `
query WebAnalytics($accountTag: string, $start: Date!, $end: Date!, $host: string) {
  viewer {
    accounts(filter: { accountTag: $accountTag }) {
      totals: rumPageloadEventsAdaptiveGroups(
        limit: 1,
        filter: { date_geq: $start, date_leq: $end, requestHost: $host }
      ) { count sum { visits } }
      timeline: rumPageloadEventsAdaptiveGroups(
        limit: 90,
        orderBy: [date_ASC],
        filter: { date_geq: $start, date_leq: $end, requestHost: $host }
      ) { count sum { visits } dimensions { date } }
      topPages: rumPageloadEventsAdaptiveGroups(
        limit: 500,
        orderBy: [count_DESC],
        filter: { date_geq: $start, date_leq: $end, requestHost: $host }
      ) { count sum { visits } dimensions { requestPath } }
      referrers: rumPageloadEventsAdaptiveGroups(
        limit: 250,
        orderBy: [count_DESC],
        filter: { date_geq: $start, date_leq: $end, requestHost: $host }
      ) { count dimensions { refererHost } }
      devices: rumPageloadEventsAdaptiveGroups(
        limit: 30,
        orderBy: [count_DESC],
        filter: { date_geq: $start, date_leq: $end, requestHost: $host }
      ) { count dimensions { deviceType } }
    }
  }
}`;

// These breakdowns are useful but not required for the traffic dashboard. They
// live in a separate query so a plan/schema limitation cannot hide the core
// Visits and Page Views figures.
export const INSIGHTS_QUERY = `
query AnalyticsInsights(
  $accountTag: string,
  $start: Date!,
  $end: Date!,
  $previousStart: Date!,
  $previousEnd: Date!,
  $host: string
) {
  viewer {
    accounts(filter: { accountTag: $accountTag }) {
      previousTotals: rumPageloadEventsAdaptiveGroups(
        limit: 1,
        filter: { date_geq: $previousStart, date_leq: $previousEnd, requestHost: $host }
      ) { count sum { visits } }
      previousPages: rumPageloadEventsAdaptiveGroups(
        limit: 500,
        orderBy: [count_DESC],
        filter: { date_geq: $previousStart, date_leq: $previousEnd, requestHost: $host }
      ) { count sum { visits } dimensions { requestPath } }
      countries: rumPageloadEventsAdaptiveGroups(
        limit: 20,
        orderBy: [count_DESC],
        filter: { date_geq: $start, date_leq: $end, requestHost: $host }
      ) { count dimensions { countryName } }
      browsers: rumPageloadEventsAdaptiveGroups(
        limit: 12,
        orderBy: [count_DESC],
        filter: { date_geq: $start, date_leq: $end, requestHost: $host }
      ) { count dimensions { userAgentBrowser } }
      operatingSystems: rumPageloadEventsAdaptiveGroups(
        limit: 12,
        orderBy: [count_DESC],
        filter: { date_geq: $start, date_leq: $end, requestHost: $host }
      ) { count dimensions { userAgentOS } }
    }
  }
}`;

// Navigation Type was added to Cloudflare Web Analytics after the original
// RUM dataset. Keep it isolated so an older account schema cannot suppress the
// audience and period-comparison query above.
export const NAVIGATION_QUERY = `
query NavigationTypes($accountTag: string, $start: Date!, $end: Date!, $host: string) {
  viewer {
    accounts(filter: { accountTag: $accountTag }) {
      navigationTypes: rumPageloadEventsAdaptiveGroups(
        limit: 20,
        orderBy: [count_DESC],
        filter: { date_geq: $start, date_leq: $end, requestHost: $host }
      ) { count dimensions { navigationType } }
    }
  }
}`;

export const WEB_VITALS_QUERY = `
query WebVitals($accountTag: string, $start: Time!, $end: Time!, $host: string) {
  viewer {
    accounts(filter: { accountTag: $accountTag }) {
      vitals: rumWebVitalsEventsAdaptiveGroups(
        limit: 1,
        filter: { datetime_geq: $start, datetime_leq: $end, requestHost: $host }
      ) {
        count
        quantiles {
          largestContentfulPaintP75
          interactionToNextPaintP75
          cumulativeLayoutShiftP75
          firstContentfulPaintP75
          timeToFirstByteP75
        }
      }
      vitalPages: rumWebVitalsEventsAdaptiveGroups(
        limit: 50,
        orderBy: [count_DESC],
        filter: { datetime_geq: $start, datetime_leq: $end, requestHost: $host }
      ) {
        count
        dimensions { requestPath }
        quantiles {
          largestContentfulPaintP75
          interactionToNextPaintP75
          cumulativeLayoutShiftP75
          firstContentfulPaintP75
          timeToFirstByteP75
        }
      }
      vitalDevices: rumWebVitalsEventsAdaptiveGroups(
        limit: 10,
        orderBy: [count_DESC],
        filter: { datetime_geq: $start, datetime_leq: $end, requestHost: $host }
      ) {
        count
        dimensions { deviceType }
        quantiles {
          largestContentfulPaintP75
          interactionToNextPaintP75
          cumulativeLayoutShiftP75
          firstContentfulPaintP75
          timeToFirstByteP75
        }
      }
    }
  }
}`;

export const EXACT_PATH_QUERY = `
query ExactPage($accountTag: string, $start: Date!, $end: Date!, $host: string, $path: string) {
  viewer {
    accounts(filter: { accountTag: $accountTag }) {
      page: rumPageloadEventsAdaptiveGroups(
        limit: 1,
        filter: { date_geq: $start, date_leq: $end, requestHost: $host, requestPath: $path }
      ) { count sum { visits } }
    }
  }
}`;

function isoDate(date) {
  return date.toISOString().slice(0, 10);
}

function parseDay(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error("Dates must use the YYYY-MM-DD format.");
  }
  const time = Date.parse(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(time) || isoDate(new Date(time)) !== value) {
    throw new Error("Invalid calendar date.");
  }
  return time;
}

export function resolveDateRange(values = {}, now = new Date()) {
  const period = ["7", "30", "90", "custom"].includes(values.period)
    ? values.period
    : "7";
  const endToday = isoDate(now);
  let from;
  let to;

  if (period === "custom") {
    from = values.from;
    to = values.to;
  } else {
    const start = new Date(parseDay(endToday) - (Number(period) - 1) * ONE_DAY);
    from = isoDate(start);
    to = endToday;
  }

  const fromTime = parseDay(from);
  const toTime = parseDay(to);
  if (fromTime > toTime) throw new Error("The start date must be on or before the end date.");
  if (toTime > parseDay(endToday)) throw new Error("Future dates are not allowed.");
  if ((toTime - fromTime) / ONE_DAY + 1 > MAX_DAYS) {
    throw new Error("A query can cover at most 90 days. Select a shorter range.");
  }
  return { period, from, to };
}

export function resolvePreviousRange(range) {
  const fromTime = parseDay(range.from);
  const toTime = parseDay(range.to);
  const duration = toTime - fromTime;
  const previousTo = fromTime - ONE_DAY;
  return {
    from: isoDate(new Date(previousTo - duration)),
    to: isoDate(new Date(previousTo)),
  };
}

export function normalizePath(value, hostname) {
  if (typeof value !== "string" || !value.trim()) return "";
  const raw = value.trim();
  let parsed;
  try {
    parsed = new URL(raw, `https://${hostname}`);
  } catch {
    throw new Error("Invalid URL or path.");
  }
  if (parsed.hostname.toLowerCase() !== hostname.toLowerCase()) {
    throw new Error(`The URL must belong to the analytics property ${hostname}.`);
  }
  if (raw.length > 2048) throw new Error("The URL is too long.");
  return parsed.pathname || "/";
}

function asCount(value) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : 0;
}

function asMetric(value, divisor = 1) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number / divisor : null;
}

function namedCounts(rows, dimension, fallback = "Unknown") {
  return (rows ?? []).map((row) => ({
    name: row.dimensions?.[dimension] || fallback,
    count: asCount(row.count),
  }));
}

function vitalsFromRow(row) {
  const quantiles = row?.quantiles;
  if (!row || !quantiles) return null;
  return {
    samples: asCount(row.count),
    lcpMs: asMetric(quantiles.largestContentfulPaintP75, 1_000),
    inpMs: asMetric(quantiles.interactionToNextPaintP75, 1_000),
    cls: asMetric(quantiles.cumulativeLayoutShiftP75),
    fcpMs: asMetric(quantiles.firstContentfulPaintP75, 1_000),
    ttfbMs: asMetric(quantiles.timeToFirstByteP75, 1_000),
  };
}

export function groupAcquisitionChannels(referrers) {
  const channels = new Map([
    ["Direct", 0],
    ["Organic Search", 0],
    ["Social", 0],
    ["Referral", 0],
  ]);
  for (const item of referrers) {
    const source = item.name.toLowerCase();
    let channel = "Referral";
    if (/^direct\b|unknown|not set|none/.test(source)) channel = "Direct";
    else if (/google\.|bing\.|yahoo\.|duckduckgo\.|baidu\.|yandex\.|ecosia\./.test(source)) {
      channel = "Organic Search";
    } else if (
      /facebook\.|instagram\.|linkedin\.|t\.co$|twitter\.|(^|\.)x\.com$|youtube\.|reddit\.|pinterest\.|tiktok\./.test(source)
    ) {
      channel = "Social";
    }
    channels.set(channel, channels.get(channel) + item.count);
  }
  return [...channels].map(([name, count]) => ({ name, count })).filter((item) => item.count > 0);
}

function errorMessage(reason) {
  return reason instanceof Error ? reason.message : String(reason);
}

function firstAccount(body) {
  if (Array.isArray(body?.errors) && body.errors.length) {
    const message = body.errors.map((error) => error.message).filter(Boolean).join("; ");
    throw new Error(`Cloudflare GraphQL: ${message.slice(0, 260) || "Query failed."}`);
  }
  const account = body?.data?.viewer?.accounts?.[0];
  if (!account) throw new Error("Analytics account not found. Check the Account ID and read permission.");
  return account;
}

async function queryCloudflare(token, query, variables, transport) {
  const response = await transport(GRAPHQL_ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) {
    throw new Error(
      `Cloudflare API returned HTTP ${response.status}. Check the API token, permissions, and connectivity.`,
    );
  }
  return firstAccount(await response.json());
}

export async function loadAnalytics({ token, accountTag, hostname, range, path = "", transport = fetch }) {
  if (!token) throw new Error("Missing Worker Secret CF_ANALYTICS_API_TOKEN.");
  if (!/^[a-f0-9]{32}$/i.test(accountTag || "")) {
    throw new Error("Account ID must be a 32-character hexadecimal string.");
  }
  if (!/^[a-z0-9.-]+$/i.test(hostname || "")) throw new Error("Invalid hostname.");

  const variables = {
    accountTag,
    host: hostname.toLowerCase(),
    start: range.from,
    end: range.to,
  };
  const account = await queryCloudflare(token, DASHBOARD_QUERY, variables, transport);
  const total = account.totals?.[0] ?? {};
  const previousRange = resolvePreviousRange(range);

  // Keep source counts as returned by RUM, and don't fill a failed request with zeros.
  const result = {
    visits: asCount(total.sum?.visits),
    pageViews: asCount(total.count),
    timeline: (account.timeline ?? [])
      .filter((row) => /^\d{4}-\d{2}-\d{2}$/.test(row.dimensions?.date ?? ""))
      .map((row) => ({
        date: row.dimensions.date,
        visits: asCount(row.sum?.visits),
        pageViews: asCount(row.count),
      }))
      .sort((a, b) => a.date.localeCompare(b.date)),
    topPages: (account.topPages ?? []).map((row) => ({
      path: row.dimensions?.requestPath || "/",
      pageViews: asCount(row.count),
      visits: asCount(row.sum?.visits),
    })),
    contentEntries: [],
    referrers: namedCounts(account.referrers, "refererHost", "Direct / Unknown"),
    devices: namedCounts(account.devices, "deviceType"),
    countries: [],
    browsers: [],
    operatingSystems: [],
    navigationTypes: [],
    channels: [],
    previous: null,
    previousRange,
    webVitals: null,
    vitalPages: [],
    vitalsByDevice: [],
    warnings: [],
    selectedPath: null,
  };
  result.channels = groupAcquisitionChannels(result.referrers);

  const [insightsResult, vitalsResult, navigationResult] = await Promise.allSettled([
    queryCloudflare(
      token,
      INSIGHTS_QUERY,
      {
        ...variables,
        previousStart: previousRange.from,
        previousEnd: previousRange.to,
      },
      transport,
    ),
    queryCloudflare(
      token,
      WEB_VITALS_QUERY,
      {
        accountTag,
        host: hostname.toLowerCase(),
        start: `${range.from}T00:00:00.000Z`,
        end: `${range.to}T23:59:59.999Z`,
      },
      transport,
    ),
    queryCloudflare(token, NAVIGATION_QUERY, variables, transport),
  ]);

  if (insightsResult.status === "fulfilled") {
    const insights = insightsResult.value;
    const previous = insights.previousTotals?.[0];
    result.previous = {
      visits: asCount(previous?.sum?.visits),
      pageViews: asCount(previous?.count),
    };
    result.countries = namedCounts(insights.countries, "countryName");
    result.browsers = namedCounts(insights.browsers, "userAgentBrowser");
    result.operatingSystems = namedCounts(insights.operatingSystems, "userAgentOS");
    const previousPages = new Map(
      (insights.previousPages ?? []).map((row) => [
        row.dimensions?.requestPath || "/",
        { pageViews: asCount(row.count), visits: asCount(row.sum?.visits) },
      ]),
    );
    result.topPages = result.topPages.map((page) => {
      const previousPage = previousPages.get(page.path) ?? { pageViews: 0, visits: 0 };
      return {
        ...page,
        previousPageViews: previousPage.pageViews,
        previousVisits: previousPage.visits,
        changePct: previousPage.pageViews > 0
          ? (page.pageViews - previousPage.pageViews) / previousPage.pageViews
          : null,
        isNew: previousPage.pageViews === 0 && page.pageViews > 0,
      };
    });
  } else {
    result.warnings.push(`Previous-period comparison and audience data: ${errorMessage(insightsResult.reason)}`);
  }

  if (vitalsResult.status === "fulfilled") {
    const vitals = vitalsResult.value;
    result.webVitals = vitalsFromRow(vitals.vitals?.[0]);
    result.vitalPages = (vitals.vitalPages ?? []).flatMap((row) => {
      const metrics = vitalsFromRow(row);
      return metrics
        ? [{ path: row.dimensions?.requestPath || "/", ...metrics }]
        : [];
    });
    result.vitalsByDevice = (vitals.vitalDevices ?? []).flatMap((row) => {
      const metrics = vitalsFromRow(row);
      return metrics
        ? [{ name: row.dimensions?.deviceType || "Unknown", ...metrics }]
        : [];
    });
  } else {
    result.warnings.push(`Core Web Vitals: ${errorMessage(vitalsResult.reason)}`);
  }

  if (navigationResult.status === "fulfilled") {
    result.navigationTypes = namedCounts(
      navigationResult.value.navigationTypes,
      "navigationType",
    );
  } else {
    result.warnings.push(`Navigation type: ${errorMessage(navigationResult.reason)}`);
  }

  if (path) {
    const selected = await queryCloudflare(
      token,
      EXACT_PATH_QUERY,
      { ...variables, path },
      transport,
    );
    const page = selected.page?.[0] ?? {};
    result.selectedPath = {
      path,
      pageViews: asCount(page.count),
      visits: asCount(page.sum?.visits),
    };
  }

  return result;
}
