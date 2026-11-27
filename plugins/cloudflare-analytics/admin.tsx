import { Button, Loader } from "@cloudflare/kumo";
import type { PluginAdminExports } from "emdash";
import { apiFetch, parseApiResponse } from "emdash/plugin-utils";
import * as React from "react";
import "./admin.css";

const API_URL = "/_emdash/api/plugins/cloudflare-web-analytics/analytics";

type CountItem = { name: string; count: number };
type VitalMetrics = {
  samples: number;
  lcpMs: number | null;
  inpMs: number | null;
  cls: number | null;
  fcpMs: number | null;
  ttfbMs: number | null;
};
type PageMetric = {
  path: string;
  pageViews: number;
  visits: number;
  previousPageViews?: number;
  changePct?: number | null;
  isNew?: boolean;
  title?: string;
  contentType?: string;
  collection?: string | null;
  locale?: string | null;
  matched?: boolean;
};
type VitalPage = VitalMetrics & Partial<PageMetric> & { path: string };
type AnalyticsResult = {
  visits: number;
  pageViews: number;
  previous: { visits: number; pageViews: number } | null;
  previousRange: { from: string; to: string };
  timeline: Array<{ date: string; visits: number; pageViews: number }>;
  topPages: PageMetric[];
  contentEntries: PageMetric[];
  selectedPath: PageMetric | null;
  referrers: CountItem[];
  channels: CountItem[];
  devices: CountItem[];
  countries: CountItem[];
  browsers: CountItem[];
  operatingSystems: CountItem[];
  navigationTypes: CountItem[];
  webVitals: VitalMetrics | null;
  vitalPages: VitalPage[];
  vitalsByDevice: Array<CountItem & VitalMetrics>;
  contentMatch?: { matched: number; total: number; rate: number };
  warnings: string[];
};
type DashboardPayload = {
  hostname: string;
  range: { period: string; from: string; to: string };
  path: string;
  generatedAt: string;
  durationMs?: number;
  result?: AnalyticsResult;
  error?: string;
};
type Filters = { period: string; from: string; to: string; path: string };

async function parseDashboardResponse(response: Response) {
  if (!response.ok) {
    const fallback = `HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ""}`;
    const body = await response.clone().json().catch(() => null) as { error?: { message?: string } } | null;
    const serverMessage = body?.error?.message?.trim();
    const ray = response.headers.get("cf-ray");
    throw new Error(`${serverMessage || fallback}${ray ? ` · CF-Ray ${ray}` : ""}`);
  }
  return parseApiResponse<DashboardPayload>(response, "Unable to load Website Analytics");
}

const compactNumber = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const integer = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
const percent = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 1 });
const dateTime = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" });

function ratio(numerator: number, denominator: number) {
  return denominator > 0 ? numerator / denominator : 0;
}

function delta(current: number, previous: number | null | undefined) {
  if (previous === null || previous === undefined || previous === 0) return null;
  return (current - previous) / previous;
}

function formatDelta(value: number | null) {
  if (value === null) return "No comparison period";
  if (value === 0) return "No change from previous period";
  return `${value > 0 ? "+" : ""}${percent.format(value)} vs. previous period`;
}

function duration(value: number | null) {
  if (value === null) return "—";
  return value >= 1_000 ? `${decimal.format(value / 1_000)} s` : `${integer.format(value)} ms`;
}

function metricGrade(value: number | null, good: number, poor: number) {
  if (value === null) return { label: "Insufficient data", tone: "neutral" };
  if (value <= good) return { label: "Good", tone: "good" };
  if (value <= poor) return { label: "Needs improvement", tone: "warn" };
  return { label: "Poor", tone: "bad" };
}

const TONE_COLORS: Record<string, string> = {
  blue: "#0866ff",
  teal: "#0f8a7b",
  violet: "#7c3aed",
  amber: "#d97706",
};

function Sparkline({ values, tone }: { values: number[]; tone: string }) {
  const gradientId = React.useId();
  if (!values.length) return null;
  const width = 280;
  const height = 58;
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const span = Math.max(max - min, 1);
  const points = values.map((value, index) => {
    const x = values.length === 1 ? width / 2 : (index / (values.length - 1)) * width;
    const y = height - 4 - ((value - min) / span) * (height - 12);
    return `${x},${y}`;
  }).join(" ");
  const area = `0,${height} ${points} ${width},${height}`;
  const color = TONE_COLORS[tone] || TONE_COLORS.blue;
  return (
    <svg className="wa-sparkline" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={color} stopOpacity=".24" /><stop offset="1" stopColor={color} stopOpacity="0" /></linearGradient></defs>
      <polygon points={area} fill={`url(#${gradientId})`} />
      <polyline points={points} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function MiniComposition({ items }: { items: CountItem[] }) {
  const visible = items.filter((item) => item.count > 0).slice(0, 5);
  const total = visible.reduce((sum, item) => sum + item.count, 0);
  if (!total) return null;
  return (
    <div className="wa-metric-composition" aria-label="Device share">
      {visible.map((item, index) => (
        <i key={item.name} title={`${item.name}: ${percent.format(item.count / total)}`} style={{ width: `${ratio(item.count, total) * 100}%`, background: PALETTE[index % PALETTE.length] }} />
      ))}
    </div>
  );
}

function MetricCard({
  label,
  value,
  note,
  change,
  isNew = false,
  tone = "blue",
  series,
  composition,
}: {
  label: string;
  value: string;
  note?: string;
  change?: number | null;
  isNew?: boolean;
  tone?: string;
  series?: number[];
  composition?: CountItem[];
}) {
  return (
    <article className={`wa-metric wa-metric--${tone}`}>
      <div className="wa-metric__head"><span>{label}</span><i /></div>
      <div className="wa-metric__value-row">
        <strong>{value}</strong>
        {change !== undefined && (
          <span
            className={`wa-trend ${isNew || (change !== null && change > 0) ? "is-up" : change !== null && change < 0 ? "is-down" : change === 0 ? "is-flat" : "is-neutral"}`}
            title={change === null && !isNew ? "Comparison data is unavailable" : "Compared with the previous period"}
          >
            {isNew ? "↑ New" : change === null ? "—" : change > 0 ? `↑ ${percent.format(change)}` : change < 0 ? `↓ ${percent.format(Math.abs(change))}` : "→ 0.0%"}
          </span>
        )}
      </div>
      {note && <p>{note}</p>}
      {series?.length ? <Sparkline values={series} tone={tone} /> : composition?.length ? <MiniComposition items={composition} /> : null}
    </article>
  );
}

function TrafficChart({ data }: { data: AnalyticsResult["timeline"] }) {
  const [hoveredIndex, setHoveredIndex] = React.useState<number | null>(null);
  const gradientId = React.useId();
  if (!data.length) return <EmptyState text="No trend data is available for the selected period." />;
  const width = 1_000;
  const height = 300;
  const padX = 48;
  const padTop = 16;
  const padBottom = 36;
  const plotHeight = height - padTop - padBottom;
  const max = Math.max(...data.flatMap((point) => [point.visits, point.pageViews]), 1);
  const xFor = (index: number) => padX + (index / Math.max(data.length - 1, 1)) * (width - padX * 2);
  const yFor = (value: number) => padTop + (1 - value / max) * plotHeight;
  const toPoints = (key: "visits" | "pageViews") => data.map((point, index) => {
    return `${xFor(index)},${yFor(point[key])}`;
  }).join(" ");
  const viewsPoints = toPoints("pageViews");
  const visitsPoints = toPoints("visits");
  const baseline = height - padBottom;
  const areaPoints = `${padX},${baseline} ${viewsPoints} ${width - padX},${baseline}`;
  const peak = data.reduce((current, point) => point.pageViews > current.pageViews ? point : current, data[0]);
  const hovered = hoveredIndex === null ? null : data[hoveredIndex];
  const tickIndexes = [...new Set([0, Math.floor((data.length - 1) / 2), data.length - 1])];
  const onPointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const chartX = ((event.clientX - bounds.left) / Math.max(bounds.width, 1)) * width;
    const ratioX = Math.min(1, Math.max(0, (chartX - padX) / (width - padX * 2)));
    setHoveredIndex(Math.round(ratioX * Math.max(data.length - 1, 0)));
  };
  return (
    <div className="wa-chart-card">
      <div className="wa-section-heading">
        <div><span>Traffic performance</span><h2>Daily trend</h2></div>
        <div className="wa-chart-meta">
          <div><small>Peak day</small><strong>{peak.date}</strong></div>
          <div className="wa-legend"><span className="is-blue">Page views</span><span className="is-teal">Visits</span></div>
        </div>
      </div>
      <div className="wa-line-chart" onPointerLeave={() => setHoveredIndex(null)}>
        <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Daily page views and visits chart" onPointerMove={onPointerMove}>
          <defs><linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#0866ff" stopOpacity=".22" /><stop offset="1" stopColor="#0866ff" stopOpacity=".02" /></linearGradient></defs>
          {[0, .25, .5, .75, 1].map((position) => {
            const y = padTop + position * plotHeight;
            return <g key={position}><line x1={padX} x2={width - padX} y1={y} y2={y} className="wa-chart-grid" /><text x={padX - 10} y={y + 4} textAnchor="end" className="wa-chart-tick">{compactNumber.format(Math.round(max * (1 - position)))}</text></g>;
          })}
          {tickIndexes.map((index) => <text key={index} x={xFor(index)} y={height - 8} textAnchor={index === 0 ? "start" : index === data.length - 1 ? "end" : "middle"} className="wa-chart-tick">{data[index]?.date.slice(5)}</text>)}
          <polygon points={areaPoints} className="wa-area" fill={`url(#${gradientId})`} />
          <polyline points={viewsPoints} className="wa-line wa-line--views" />
          <polyline points={visitsPoints} className="wa-line wa-line--visits" />
          {hovered && hoveredIndex !== null ? <g className="wa-chart-focus">
            <line x1={xFor(hoveredIndex)} x2={xFor(hoveredIndex)} y1={padTop} y2={baseline} />
            <circle cx={xFor(hoveredIndex)} cy={yFor(hovered.pageViews)} r="5" className="is-views" />
            <circle cx={xFor(hoveredIndex)} cy={yFor(hovered.visits)} r="5" className="is-visits" />
          </g> : null}
          <rect x={padX} y={padTop} width={width - padX * 2} height={plotHeight} fill="transparent" />
        </svg>
        {hovered && hoveredIndex !== null ? <div className="wa-chart-tooltip" style={{ left: `${Math.min(88, Math.max(12, (xFor(hoveredIndex) / width) * 100))}%` }}><strong>{hovered.date}</strong><span><i className="is-blue" />Page views <b>{integer.format(hovered.pageViews)}</b></span><span><i className="is-teal" />Visits <b>{integer.format(hovered.visits)}</b></span></div> : null}
      </div>
    </div>
  );
}

const PALETTE = ["#2563eb", "#0d9488", "#f59e0b", "#8b5cf6", "#ec4899", "#64748b"];

function DonutChart({ items, label }: { items: CountItem[]; label: string }) {
  const visible = items.filter((item) => item.count > 0).slice(0, 6);
  const total = visible.reduce((sum, item) => sum + item.count, 0);
  if (!total) return <EmptyState text={`No ${label.toLowerCase()} data is available.`} />;
  let offset = 0;
  return (
    <div className="wa-donut-wrap">
      <svg className="wa-donut" viewBox="0 0 42 42" aria-hidden="true">
        <circle cx="21" cy="21" r="15.915" className="wa-donut__track" />
        {visible.map((item, index) => {
          const share = (item.count / total) * 100;
          const circle = (
            <circle
              key={item.name}
              cx="21" cy="21" r="15.915"
              stroke={PALETTE[index % PALETTE.length]}
              strokeDasharray={`${share} ${100 - share}`}
              strokeDashoffset={-offset}
              className="wa-donut__segment"
            />
          );
          offset += share;
          return circle;
        })}
      </svg>
      <div className="wa-donut__center"><strong>{compactNumber.format(total)}</strong><span>{label}</span></div>
      <div className="wa-donut-legend">
        {visible.map((item, index) => (
          <div key={item.name}><i style={{ background: PALETTE[index % PALETTE.length] }} /><span>{item.name}</span><strong>{percent.format(item.count / total)}</strong></div>
        ))}
      </div>
    </div>
  );
}

function Distribution({ items, total, limit = 8 }: { items: CountItem[]; total?: number; limit?: number }) {
  const shown = items.filter((item) => item.count > 0).slice(0, limit);
  const denominator = total || shown.reduce((sum, item) => sum + item.count, 0);
  const max = Math.max(...shown.map((item) => item.count), 1);
  return (
    <div className="wa-distribution">
      {shown.map((item, index) => (
        <div className="wa-bar-row" key={item.name}>
          <div><span>{item.name}</span><strong>{integer.format(item.count)}</strong></div>
          <div className="wa-bar"><i style={{ width: `${ratio(item.count, max) * 100}%`, background: PALETTE[index % PALETTE.length] }} /></div>
          <small>{percent.format(ratio(item.count, denominator))}</small>
        </div>
      ))}
      {!shown.length && <EmptyState text="No data is available for this segment." />}
    </div>
  );
}

const COUNTRY_POINTS: Record<string, [number, number]> = {
  argentina: [216, 302], australia: [620, 276], austria: [382, 118], belgium: [366, 108], brazil: [241, 244],
  canada: [142, 82], chile: [203, 281], china: [535, 145], colombia: [202, 207], denmark: [374, 92],
  egypt: [410, 172], finland: [398, 74], france: [359, 121], germany: [374, 109], greece: [395, 137],
  hongkong: [570, 178], india: [493, 182], indonesia: [575, 231], ireland: [344, 105], israel: [421, 161],
  italy: [380, 135], japan: [616, 143], malaysia: [556, 213], mexico: [157, 167], netherlands: [368, 101],
  newzealand: [682, 302], nigeria: [374, 205], norway: [378, 78], pakistan: [474, 171], peru: [199, 236],
  philippines: [591, 199], poland: [392, 108], portugal: [340, 132], russia: [490, 83], saudiarabia: [449, 181],
  singapore: [557, 220], southafrica: [397, 289], southkorea: [594, 147], spain: [348, 131], sweden: [388, 82],
  switzerland: [370, 121], taiwan: [580, 171], thailand: [547, 193], turkey: [421, 139], ukraine: [414, 111],
  unitedarabemirates: [465, 184], unitedkingdom: [350, 107], unitedstates: [151, 132], usa: [151, 132], vietnam: [563, 190],
};

function countryKey(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z]/g, "");
}

function GeoReach({ items, total }: { items: CountItem[]; total?: number }) {
  const visible = items.filter((item) => item.count > 0).slice(0, 10);
  const mapped = visible.flatMap((item) => {
    const point = COUNTRY_POINTS[countryKey(item.name)];
    return point ? [{ ...item, point }] : [];
  });
  const max = Math.max(...visible.map((item) => item.count), 1);
  if (!visible.length) return <EmptyState text="No country data is available for this period." />;
  return (
    <div className="wa-geo-layout">
      <div className="wa-world-map" role="img" aria-label={`Traffic reached ${visible.length} leading countries`}>
        <svg viewBox="0 0 720 340" aria-hidden="true">
          <g className="wa-world-map__grid"><path d="M0 85H720M0 170H720M0 255H720M180 0V340M360 0V340M540 0V340" /></g>
          <g className="wa-world-map__land">
            <path d="M55 67l45-33 83 3 58 33-18 31-39 11-19 36-35 17-30-20-27-39-31-9z" />
            <path d="M190 176l43 11 31 34-13 55-28 53-19-30 5-39-27-39z" />
            <path d="M326 73l44-24 51 12 28 25-13 31-38 8-26 30-39-18-19-31z" />
            <path d="M351 145l54-7 42 38-7 56-34 69-34-19-10-57-30-39z" />
            <path d="M424 70l83-36 120 20 55 45-27 46-69 6-28 48-45-23-37-42-48-8-20-31z" />
            <path d="M578 243l62-13 45 36-20 42-66 3-34-35z" />
          </g>
          <g className="wa-world-map__points">
            {mapped.map((item, index) => {
              const [x, y] = item.point;
              const radius = 4 + Math.sqrt(ratio(item.count, max)) * 11;
              return <g key={item.name}><circle cx={x} cy={y} r={radius} style={{ "--wa-point-opacity": String(.34 + ratio(item.count, max) * .46) } as React.CSSProperties}><title>{item.name}: {integer.format(item.count)} page views</title></circle>{index < 3 ? <text x={x + radius + 5} y={y + 4}>{item.name}</text> : null}</g>;
            })}
          </g>
        </svg>
        <div className="wa-map-caption"><span><i />Top traffic locations</span><small>{mapped.length} of {visible.length} locations plotted</small></div>
      </div>
      <Distribution items={visible} total={total || visible.reduce((sum, item) => sum + item.count, 0)} limit={10} />
    </div>
  );
}

function StackedComposition({ items, label }: { items: CountItem[]; label: string }) {
  const visible = items.filter((item) => item.count > 0).slice(0, 6);
  const total = visible.reduce((sum, item) => sum + item.count, 0);
  if (!total) return <EmptyState text={`No ${label.toLowerCase()} data is available.`} />;
  return (
    <div className="wa-composition">
      <div className="wa-composition__summary"><strong>{compactNumber.format(total)}</strong><span>{label}</span></div>
      <div className="wa-composition__track" role="img" aria-label={`${label} composition`}>
        {visible.map((item, index) => <i key={item.name} style={{ width: `${ratio(item.count, total) * 100}%`, background: PALETTE[index % PALETTE.length] }} />)}
      </div>
      <div className="wa-composition__legend">
        {visible.map((item, index) => (
          <div key={item.name}>
            <i style={{ background: PALETTE[index % PALETTE.length] }} />
            <span>{item.name}</span>
            <strong>{percent.format(ratio(item.count, total))}</strong>
            <small>{integer.format(item.count)}</small>
          </div>
        ))}
      </div>
    </div>
  );
}

function RankedPathBars({ pages, hostname }: { pages: PageMetric[]; hostname: string }) {
  const visible = pages.filter((page) => page.pageViews > 0).slice(0, 6);
  const max = Math.max(...visible.map((page) => page.pageViews), 1);
  return (
    <div className="wa-path-bars">
      {visible.map((page, index) => (
        <div className="wa-path-bar" key={page.path}>
          <span className="wa-path-bar__rank">{String(index + 1).padStart(2, "0")}</span>
          <div>
            <div className="wa-path-bar__label"><a href={`https://${hostname}${page.path}`} target="_blank" rel="noreferrer" title={page.title || page.path}>{page.path}</a><strong>{integer.format(page.pageViews)}</strong></div>
            <div className="wa-path-bar__track"><i style={{ width: `${ratio(page.pageViews, max) * 100}%` }} /></div>
          </div>
        </div>
      ))}
      {!visible.length && <EmptyState text="No page-path data is available." />}
    </div>
  );
}

function TreemapChart({ items, label }: { items: CountItem[]; label: string }) {
  const visible = items.filter((item) => item.count > 0).slice(0, 8);
  const total = visible.reduce((sum, item) => sum + item.count, 0);
  if (!total) return <EmptyState text={`No ${label.toLowerCase()} data is available.`} />;
  return (
    <div className="wa-treemap" role="img" aria-label={`${label} share`}>
      {visible.map((item, index) => (
        <article
          key={item.name}
          className={index === 0 ? "is-primary" : index === 1 ? "is-secondary" : ""}
          style={{ "--wa-chart-color": PALETTE[index % PALETTE.length] } as React.CSSProperties}
          title={`${item.name}: ${integer.format(item.count)} (${percent.format(ratio(item.count, total))})`}
        >
          <span>{item.name}</span>
          <strong>{integer.format(item.count)}</strong>
          <small>{percent.format(ratio(item.count, total))}</small>
        </article>
      ))}
    </div>
  );
}

function VerticalBarChart({ items, label, limit = 8 }: { items: CountItem[]; label: string; limit?: number }) {
  const visible = items.filter((item) => item.count > 0).slice(0, limit);
  const max = Math.max(...visible.map((item) => item.count), 1);
  if (!visible.length) return <EmptyState text={`No ${label.toLowerCase()} data is available.`} />;
  return (
    <div className="wa-column-chart" role="img" aria-label={`${label} comparison`}>
      {visible.map((item, index) => (
        <div className="wa-column" key={item.name} title={`${item.name}: ${integer.format(item.count)}`}>
          <strong>{compactNumber.format(item.count)}</strong>
          <div className="wa-column__track"><i style={{ height: `${ratio(item.count, max) * 100}%`, background: PALETTE[index % PALETTE.length] }} /></div>
          <span>{item.name}</span>
        </div>
      ))}
    </div>
  );
}

function PagePathTable({ pages, hostname }: { pages: PageMetric[]; hostname: string }) {
  return (
    <div className="wa-table-wrap">
      <table className="wa-table wa-content-entry-table">
        <thead><tr><th>Rank</th><th>Page path</th><th>Visits</th><th>Page views</th><th>Change</th></tr></thead>
        <tbody>
          {pages.map((page, index) => (
            <tr key={page.path}>
              <td className="wa-rank">{String(index + 1).padStart(2, "0")}</td>
              <td className="wa-path-cell"><a href={`https://${hostname}${page.path}`} target="_blank" rel="noreferrer" title={page.title || page.path}>{page.path}</a></td>
              <td>{integer.format(page.visits)}</td>
              <td><strong>{integer.format(page.pageViews)}</strong></td>
              <td><ChangeBadge value={page.changePct ?? null} isNew={page.isNew} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      {!pages.length && <EmptyState text="No page paths match the current search." />}
    </div>
  );
}

function ChangeBadge({ value, isNew }: { value: number | null; isNew?: boolean }) {
  if (isNew) return <span className="wa-change is-new">New</span>;
  if (value === null) return <span className="wa-change is-flat">—</span>;
  return <span className={`wa-change ${value > 0 ? "is-up" : value < 0 ? "is-down" : "is-flat"}`}>{value > 0 ? "+" : ""}{percent.format(value)}</span>;
}

function VitalCard({ label, value, formatted, good, poor, target }: { label: string; value: number | null; formatted: string; good: number; poor: number; target: string }) {
  const grade = metricGrade(value, good, poor);
  const scaleMax = poor * 1.35;
  const marker = value === null ? 0 : Math.min(ratio(value, scaleMax) * 100, 100);
  return (
    <article className={`wa-vital wa-vital--${grade.tone}`}>
      <div><span>{label} p75</span><span className="wa-vital__grade">{grade.label}</span></div>
      <strong>{formatted}</strong>
      <div className="wa-vital-scale" aria-label={`${label} performance scale`}>
        <i className="is-good" style={{ width: `${ratio(good, scaleMax) * 100}%` }} />
        <i className="is-warn" style={{ width: `${ratio(poor - good, scaleMax) * 100}%` }} />
        <i className="is-bad" />
        {value !== null ? <b style={{ left: `${marker}%` }} /> : null}
      </div>
      <p>Target {target}</p>
    </article>
  );
}

function DeviceVitalComparison({ items }: { items: AnalyticsResult["vitalsByDevice"] }) {
  if (!items.length) return <EmptyState text="There are not enough device-level Web Vitals samples yet." />;
  return <div className="wa-device-vitals">{items.map((item) => <article key={item.name}>
    <div className="wa-device-vitals__head"><h3>{item.name}</h3><span>{integer.format(item.samples)} samples</span></div>
    <dl>
      <div><dt>LCP <small>2.5s target</small></dt><dd>{duration(item.lcpMs)}<Meter value={item.lcpMs} max={5_400} good={2_500} poor={4_000} /></dd></div>
      <div><dt>INP <small>200ms target</small></dt><dd>{duration(item.inpMs)}<Meter value={item.inpMs} max={675} good={200} poor={500} /></dd></div>
      <div><dt>CLS <small>0.1 target</small></dt><dd>{item.cls === null ? "—" : item.cls.toFixed(3)}<Meter value={item.cls} max={.34} good={.1} poor={.25} /></dd></div>
    </dl>
  </article>)}</div>;
}

function Meter({ value, max, good, poor }: { value: number | null; max: number; good: number; poor: number }) {
  const grade = metricGrade(value, good, poor);
  return <span className="wa-meter"><i className={`is-${grade.tone}`} style={{ width: `${Math.min(ratio(value ?? 0, max) * 100, 100)}%` }} /></span>;
}

function VitalPageTable({ pages, hostname }: { pages: VitalPage[]; hostname: string }) {
  const sorted = [...pages].filter((page) => page.lcpMs !== null).sort((a, b) => (b.lcpMs ?? 0) - (a.lcpMs ?? 0)).slice(0, 15);
  return (
    <div className="wa-table-wrap">
      <table className="wa-table">
        <thead><tr><th>Page</th><th>Samples</th><th>LCP p75</th><th>INP p75</th><th>CLS p75</th><th>LCP rating</th></tr></thead>
        <tbody>{sorted.map((page) => {
          const grade = metricGrade(page.lcpMs, 2_500, 4_000);
          return (
            <tr key={page.path}>
              <td className="wa-content-cell"><a href={`https://${hostname}${page.path}`} target="_blank" rel="noreferrer" title={page.path}>{page.title || "Non-CMS content"}</a></td>
              <td>{integer.format(page.samples)}</td><td>{duration(page.lcpMs)}</td><td>{duration(page.inpMs)}</td><td>{page.cls === null ? "—" : page.cls.toFixed(3)}</td>
              <td><span className={`wa-status wa-status--${grade.tone}`}>{grade.label}</span></td>
            </tr>
          );
        })}</tbody>
      </table>
      {!sorted.length && <EmptyState text="There are not enough page-level performance samples yet." />}
    </div>
  );
}

function EmptyState({ text }: { text: string }) {
  return <div className="wa-empty">{text}</div>;
}

function SectionCard({ eyebrow, title, children, className = "" }: { eyebrow?: string; title: string; children: React.ReactNode; className?: string }) {
  return <section className={`wa-card ${className}`}><div className="wa-section-heading"><div>{eyebrow && <span>{eyebrow}</span>}<h2>{title}</h2></div></div>{children}</section>;
}

function operationalInsights(result: AnalyticsResult) {
  const items: Array<{ tone: string; title: string; body: string }> = [];
  const topFiveShare = ratio(result.topPages.slice(0, 5).reduce((sum, page) => sum + page.pageViews, 0), result.pageViews);
  const mobileShare = ratio(result.devices.filter((item) => /mobile|phone|tablet/i.test(item.name)).reduce((sum, item) => sum + item.count, 0), result.pageViews);
  const organic = result.channels.find((item) => item.name === "Organic Search")?.count ?? 0;
  const growth = delta(result.pageViews, result.previous?.pageViews);
  if (growth !== null) items.push({ tone: growth >= 0 ? "good" : "bad", title: growth >= 0 ? "Traffic is growing" : "Traffic is declining", body: `${formatDelta(growth)}. Review pages with the largest movement in the Content report.` });
  if (topFiveShare >= 0.65) items.push({ tone: "warn", title: "High traffic concentration", body: `${percent.format(topFiveShare)} of page views come from the top five entries. Expand related content clusters to reduce dependency.` });
  if (mobileShare >= 0.55 && result.webVitals?.lcpMs && result.webVitals.lcpMs > 2_500) items.push({ tone: "bad", title: "Prioritize mobile performance", body: `${percent.format(mobileShare)} of traffic is mobile while LCP p75 is ${duration(result.webVitals.lcpMs)}.` });
  if (ratio(organic, result.pageViews) < 0.1) items.push({ tone: "neutral", title: "Organic Search is underdeveloped", body: "Organic search contributes less than 10%. Review SEO titles, internal links, and indexability for priority content." });
  if (result.contentMatch && result.contentMatch.rate < 0.9) items.push({ tone: "warn", title: "Unmatched CMS URLs", body: `${result.contentMatch.total - result.contentMatch.matched} top URLs have no matching CMS entry. They may be legacy redirects or system pages.` });
  return items.slice(0, 4);
}

function Overview({ data }: { data: DashboardPayload }) {
  const result = data.result!;
  const viewsPerVisit = ratio(result.pageViews, result.visits);
  const previousDepth = result.previous ? ratio(result.previous.pageViews, result.previous.visits) : null;
  const mobile = result.devices.filter((item) => /mobile|phone|tablet/i.test(item.name)).reduce((sum, item) => sum + item.count, 0);
  const pageViewSeries = result.timeline.map((point) => point.pageViews);
  const visitSeries = result.timeline.map((point) => point.visits);
  const depthSeries = result.timeline.map((point) => ratio(point.pageViews, point.visits));
  const insights = operationalInsights(result);
  return <>
    <div className="wa-metric-grid">
      <MetricCard label="Page views" value={integer.format(result.pageViews)} change={delta(result.pageViews, result.previous?.pageViews)} isNew={result.previous?.pageViews === 0 && result.pageViews > 0} tone="blue" series={pageViewSeries} />
      <MetricCard label="Visits" value={integer.format(result.visits)} change={delta(result.visits, result.previous?.visits)} isNew={result.previous?.visits === 0 && result.visits > 0} tone="teal" series={visitSeries} />
      <MetricCard label="Pages / visit" value={decimal.format(viewsPerVisit)} change={delta(viewsPerVisit, previousDepth)} isNew={previousDepth === 0 && viewsPerVisit > 0} note="Session depth" tone="violet" series={depthSeries} />
      <MetricCard label="Mobile share" value={percent.format(ratio(mobile, result.pageViews))} note="Based on page views" tone="amber" composition={result.devices} />
    </div>
    <TrafficChart data={result.timeline} />
    <SectionCard eyebrow="Geographic reach" title="Traffic by country" className="wa-geo-card"><GeoReach items={result.countries} total={result.pageViews} /></SectionCard>
    <div className="wa-two-columns">
      <SectionCard eyebrow="Breakdown" title="Acquisition channels"><DonutChart items={result.channels} label="page views" /></SectionCard>
      <SectionCard eyebrow="Audience composition" title="Visitor devices"><StackedComposition items={result.devices} label="page views" /></SectionCard>
    </div>
    <div className="wa-two-columns">
      <SectionCard eyebrow="Traffic destinations" title="Top page paths"><RankedPathBars pages={result.topPages} hostname={data.hostname} /></SectionCard>
      <SectionCard eyebrow="Client landscape" title="Top browsers"><Distribution items={result.browsers} total={result.pageViews} limit={6} /></SectionCard>
    </div>
    <SectionCard eyebrow="Operations" title="Signals requiring attention">
      {insights.length ? <div className="wa-insights">{insights.map((item) => <article key={item.title} className={`wa-insight wa-insight--${item.tone}`}><i /><div><h3>{item.title}</h3><p>{item.body}</p></div></article>)}</div> : <EmptyState text="No operational issues were detected for this period." />}
    </SectionCard>
  </>;
}

function groupPageTraffic(pages: PageMetric[], field: "contentType" | "locale") {
  const grouped = new Map<string, number>();
  for (const page of pages) {
    const name = page[field] || (field === "contentType" ? "Non-CMS / system" : "Unknown locale");
    grouped.set(name, (grouped.get(name) || 0) + page.pageViews);
  }
  return [...grouped].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
}

function ContentPanel({ data }: { data: DashboardPayload }) {
  const result = data.result!;
  const entries = result.topPages.slice(0, 10);
  const [search, setSearch] = React.useState("");
  const needle = search.trim().toLowerCase();
  const filtered = entries.filter((entry) => !needle || entry.path.toLowerCase().includes(needle));
  const topPage = entries[0];
  const viewsPerVisit = ratio(result.pageViews, result.visits);
  const previousDepth = result.previous ? ratio(result.previous.pageViews, result.previous.visits) : null;
  const pageViewSeries = result.timeline.map((point) => point.pageViews);
  const visitSeries = result.timeline.map((point) => point.visits);
  const contentTypes = groupPageTraffic(result.topPages, "contentType");
  return <>
    {result.selectedPath && <SectionCard eyebrow="URL under analysis" title={result.selectedPath.title || "Non-CMS page"}><div className="wa-selected"><span>{result.selectedPath.path}</span><strong>{integer.format(result.selectedPath.pageViews)} page views</strong><strong>{integer.format(result.selectedPath.visits)} visits</strong></div></SectionCard>}
    <section className="wa-report-group">
      <div className="wa-report-group__title"><h2>Page performance</h2><span>URL-level reporting, including homepage, archives, taxonomies, and individual content</span></div>
      <div className="wa-metric-grid wa-content-metrics">
        <MetricCard label="Page views" value={integer.format(result.pageViews)} change={delta(result.pageViews, result.previous?.pageViews)} isNew={result.previous?.pageViews === 0 && result.pageViews > 0} tone="blue" series={pageViewSeries} />
        <MetricCard label="Visits" value={integer.format(result.visits)} change={delta(result.visits, result.previous?.visits)} isNew={result.previous?.visits === 0 && result.visits > 0} tone="teal" series={visitSeries} />
        <MetricCard label="Views / visit" value={decimal.format(viewsPerVisit)} change={delta(viewsPerVisit, previousDepth)} isNew={previousDepth === 0 && viewsPerVisit > 0} tone="violet" series={result.timeline.map((point) => ratio(point.pageViews, point.visits))} />
        <MetricCard label="Top page views" value={integer.format(topPage?.pageViews ?? 0)} note={topPage?.path || "No page traffic yet"} tone="blue" />
      </div>
    </section>
    <div className="wa-two-columns">
      <SectionCard eyebrow="Traffic concentration" title="Leading destinations"><RankedPathBars pages={result.topPages} hostname={data.hostname} /></SectionCard>
      <SectionCard eyebrow="CMS portfolio" title="Traffic by content type"><TreemapChart items={contentTypes} label="content traffic" /></SectionCard>
    </div>
    <SectionCard eyebrow="Page ranking" title="Top page paths">
      <div className="wa-content-toolbar">
        <label className="wa-search-control"><span>Search page paths</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search page path" /></label>
        <div className="wa-result-count"><strong>{integer.format(filtered.length)}</strong><span>of {integer.format(entries.length)} paths</span></div>
      </div>
      <PagePathTable pages={filtered} hostname={data.hostname} />
    </SectionCard>
  </>;
}

function AcquisitionPanel({ result }: { result: AnalyticsResult }) {
  return <div className="wa-panel-grid">
    <SectionCard eyebrow="Channel mix" title="How visitors arrive"><DonutChart items={result.channels} label="page views" /></SectionCard>
    <SectionCard eyebrow="Source ranking" title="Referring websites"><Distribution items={result.referrers} total={result.pageViews} limit={10} /></SectionCard>
    <SectionCard eyebrow="Session entry behavior" title="Navigation types" className="wa-span-2"><VerticalBarChart items={result.navigationTypes} label="navigation events" limit={8} /></SectionCard>
  </div>;
}

function AudiencePanel({ result }: { result: AnalyticsResult }) {
  return <div className="wa-panel-grid">
    <SectionCard eyebrow="Geographic reach" title="Traffic by country" className="wa-span-2 wa-geo-card"><GeoReach items={result.countries} total={result.pageViews} /></SectionCard>
    <SectionCard eyebrow="Device mix" title="Device categories"><DonutChart items={result.devices} label="page views" /></SectionCard>
    <SectionCard eyebrow="Browser landscape" title="Browsers"><Distribution items={result.browsers} total={result.pageViews} limit={10} /></SectionCard>
    <SectionCard eyebrow="Platform mix" title="Operating systems" className="wa-span-2"><StackedComposition items={result.operatingSystems} label="page views" /></SectionCard>
  </div>;
}

function PerformancePanel({ data }: { data: DashboardPayload }) {
  const vitals = data.result!.webVitals;
  if (!vitals) return <SectionCard title="Core Web Vitals"><EmptyState text="Cloudflare has not returned enough Web Vitals samples for this period." /></SectionCard>;
  return <>
    <div className="wa-vital-grid">
      <VitalCard label="LCP" value={vitals.lcpMs} formatted={duration(vitals.lcpMs)} good={2_500} poor={4_000} target="≤ 2.5 s" />
      <VitalCard label="INP" value={vitals.inpMs} formatted={duration(vitals.inpMs)} good={200} poor={500} target="≤ 200 ms" />
      <VitalCard label="CLS" value={vitals.cls} formatted={vitals.cls === null ? "—" : vitals.cls.toFixed(3)} good={0.1} poor={0.25} target="≤ 0.1" />
      <VitalCard label="FCP" value={vitals.fcpMs} formatted={duration(vitals.fcpMs)} good={1_800} poor={3_000} target="≤ 1.8 s" />
      <VitalCard label="TTFB" value={vitals.ttfbMs} formatted={duration(vitals.ttfbMs)} good={800} poor={1_800} target="≤ 800 ms" />
    </div>
    <SectionCard eyebrow={`${integer.format(vitals.samples)} RUM samples`} title="Pages to optimize first"><VitalPageTable pages={data.result!.vitalPages} hostname={data.hostname} /></SectionCard>
    <SectionCard eyebrow="Comparison" title="Web Vitals by device"><DeviceVitalComparison items={data.result!.vitalsByDevice} /></SectionCard>
  </>;
}

const TABS = [
  ["overview", "Overview"],
  ["content", "Content"],
  ["acquisition", "Acquisition"],
  ["audience", "Audience"],
  ["performance", "Performance"],
] as const;

function ConnectionError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <section className="wa-connection-error" role="alert">
      <div className="wa-connection-error__mark">!</div>
      <div className="wa-connection-error__body">
        <span className="wa-overline">Data source unavailable</span>
        <h2>Unable to sync Cloudflare Analytics</h2>
        <p>{message || "The server did not return an error message."}</p>
        <div className="wa-diagnostic">
          <span>Endpoint</span>
          <code>GET /_emdash/api/plugins/cloudflare-web-analytics/analytics</code>
        </div>
        <div className="wa-error-actions">
          <Button type="button" onClick={onRetry}>Retry connection</Button>
          <span>If the error continues, check the Worker Secret and Cloudflare request logs.</span>
        </div>
      </div>
    </section>
  );
}

function AnalyticsPage() {
  const [draft, setDraft] = React.useState<Filters>({ period: "7", from: "", to: "", path: "" });
  const [filters, setFilters] = React.useState(draft);
  const [activeTab, setActiveTab] = React.useState<(typeof TABS)[number][0]>("overview");
  const [data, setData] = React.useState<DashboardPayload | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [refreshKey, setRefreshKey] = React.useState(0);

  React.useEffect(() => {
    const controller = new AbortController();
    let timedOut = false;
    const timeout = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 30_000);
    setLoading(true);
    setError(null);
    void (async () => {
      try {
        const query = new URLSearchParams({ period: filters.period });
        if (filters.period === "custom") { query.set("from", filters.from); query.set("to", filters.to); }
        if (filters.path.trim()) query.set("path", filters.path.trim());
        const response = await apiFetch(`${API_URL}?${query}`, { signal: controller.signal });
        const payload = await parseDashboardResponse(response);
        if (controller.signal.aborted) return;
        setData(payload);
        if (payload.error) setError(payload.error);
        if (!draft.from && payload.range) setDraft((current) => ({ ...current, from: payload.range.from, to: payload.range.to }));
      } catch (cause) {
        if (timedOut) {
          setError("The request exceeded 30 seconds. The Worker may be timing out while aggregating data.");
        } else if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : "Unable to load Website Analytics");
        }
      } finally {
        window.clearTimeout(timeout);
        if (!controller.signal.aborted || timedOut) setLoading(false);
      }
    })();
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [filters, refreshKey]);

  const applyFilters = (event: React.FormEvent) => {
    event.preventDefault();
    setFilters({ ...draft });
  };

  return (
    <main className="wa-dashboard">
      <header className="wa-command-header">
        <div className="wa-brand-lockup">
          <div className="wa-product-mark"><i /><span>WA</span></div>
          <div>
            <span className="wa-overline">Cloudflare Web Analytics</span>
            <h1>Website intelligence</h1>
          </div>
        </div>
        <div className="wa-header-meta">
          <div><span>Property</span><strong>{data?.hostname || "Not connected"}</strong></div>
          <div><span>Last sync</span><strong>{data?.generatedAt ? dateTime.format(new Date(data.generatedAt)) : "—"}</strong></div>
          <button type="button" className="wa-icon-button" onClick={() => setRefreshKey((value) => value + 1)} disabled={loading} aria-label="Refresh analytics data">↻</button>
        </div>
      </header>

      <section className="wa-control-surface">
        <form className="wa-filters" onSubmit={applyFilters}>
          <label><span>Date range</span><select value={draft.period} onChange={(event) => setDraft({ ...draft, period: event.target.value })}><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="custom">Custom range</option></select></label>
          {draft.period === "custom" && <><label><span>From</span><input type="date" value={draft.from} onChange={(event) => setDraft({ ...draft, from: event.target.value })} required /></label><label><span>To</span><input type="date" value={draft.to} onChange={(event) => setDraft({ ...draft, to: event.target.value })} required /></label></>}
          <label className="wa-filter-path"><span>Analyze URL</span><input value={draft.path} onChange={(event) => setDraft({ ...draft, path: event.target.value })} placeholder="All content — or enter a specific URL" /></label>
          <button className="wa-update-button" type="submit" disabled={loading}>
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 4h14l-5.4 6.1v4.2l-3.2 1.6v-5.8z" /></svg>
            <span>{loading ? "Applying…" : "Apply filters"}</span>
          </button>
        </form>
        {data?.range && <div className="wa-range-summary"><span>Data range</span><strong>{data.range.from} → {data.range.to}</strong>{data.durationMs !== undefined && <small>{integer.format(data.durationMs)} ms</small>}</div>}
      </section>

      {data?.result?.warnings?.length ? <div className="wa-warning"><strong>Some advanced data is unavailable</strong><span>{data.result.warnings.join(" · ")}</span></div> : null}

      {data?.result && <nav className="wa-tabs" aria-label="Analytics reports">{TABS.map(([key, label]) => <button type="button" key={key} className={activeTab === key ? "is-active" : ""} onClick={() => setActiveTab(key)}>{label}</button>)}</nav>}

      {loading && !data?.result ? <div className="wa-loading"><Loader size="sm" /><div><strong>Syncing operational data</strong><span>Cloudflare RUM, CMS content, and Core Web Vitals</span></div></div> : null}
      {!loading && error && !data?.result ? <ConnectionError message={error} onRetry={() => setRefreshKey((value) => value + 1)} /> : null}
      {error && data?.result ? <div className="wa-stale-notice"><strong>Unable to refresh data.</strong><span>{error}</span></div> : null}
      {data?.result && <div className={loading ? "wa-content is-refreshing" : "wa-content"}>
        {activeTab === "overview" && <Overview data={data} />}
        {activeTab === "content" && <ContentPanel data={data} />}
        {activeTab === "acquisition" && <AcquisitionPanel result={data.result} />}
        {activeTab === "audience" && <AudiencePanel result={data.result} />}
        {activeTab === "performance" && <PerformancePanel data={data} />}
      </div>}
      {data?.result && <footer className="wa-footer">Source: Cloudflare GraphQL RUM · UTC timezone · Content titles from EmDash CMS</footer>}
    </main>
  );
}

export const pages: PluginAdminExports["pages"] = {
  "/analytics": AnalyticsPage,
};
