/**
 * Pure logic for site monitoring: limits, payload validation, scrubbing,
 * fingerprinting and rate calculation. No project imports so node:test can load it.
 */
import { z } from "zod";

export const LIMITS = {
  bodyBytes: 64 * 1024,
  batchEvents: 30,
  eventCount: 1000,
  totalRequests: 100_000,
  requestsPerMinute: 300,
  groupsPerProject: 500,
  eventsPerGroup: 100,
  retentionDays: 30,
  maxEventAgeMs: 24 * 60 * 60 * 1000,
  message: 500,
  stack: 4000,
  url: 500,
  environment: 40,
  release: 80,
} as const;

export const GROUP_STATUSES = ["open", "resolved", "ignored"] as const;
export const RANGES = ["24h", "7d", "30d"] as const;
export type Range = (typeof RANGES)[number];
export type EventKind = "error" | "request";

const eventSchema = z.object({
  type: z.enum(["error", "request"]).default("error"),
  level: z.enum(["fatal", "error", "warning"]).default("error"),
  message: z.string().optional(),
  stack: z.string().optional(),
  url: z.string().optional(),
  method: z.string().optional(),
  statusCode: z.number().finite().nullish(),
  environment: z.string().optional(),
  release: z.string().optional(),
  timestamp: z.union([z.string(), z.number()]).optional(),
  count: z.number().finite().optional(),
});

const payloadSchema = z.object({
  key: z.string().max(100).optional(),
  environment: z.string().optional(),
  release: z.string().optional(),
  events: z.array(eventSchema).max(LIMITS.batchEvents).default([]),
  requests: z.object({ total: z.number().finite() }).optional(),
});

export type IngestPayload = z.infer<typeof payloadSchema>;

export interface NormalizedEvent {
  kind: EventKind;
  level: string;
  message: string;
  stack: string;
  url: string;
  method: string;
  statusCode: number | null;
  environment: string;
  release: string;
  occurredAt: Date;
  count: number;
}

export function parsePayload(
  input: unknown
): { ok: true; payload: IngestPayload } | { ok: false; error: string } {
  const parsed = payloadSchema.safeParse(input);
  if (parsed.success) return { ok: true, payload: parsed.data };
  const issue = parsed.error.issues[0];
  return {
    ok: false,
    error: `Invalid payload${issue?.path.length ? ` at ${issue.path.join(".")}` : ""}: ${issue?.message ?? ""}`,
  };
}

/** Reads the body while counting real bytes. Returns null when it is over the cap. */
export async function readBodyCapped(
  request: Request,
  maxBytes: number = LIMITS.bodyBytes
): Promise<string | null> {
  if (Number(request.headers.get("content-length")) > maxBytes) return null;
  if (!request.body) return "";
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel().catch(() => {});
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}

// Quantifiers are bounded so hostile input cannot cause quadratic backtracking.
const REDACTIONS: [RegExp, string][] = [
  // Query strings and fragments of URLs embedded in text.
  [/\b(https?:\/\/[^\s?#"'()<>]{1,1000})[?#][^\s"'()<>:]*/gi, "$1"],
  // Credentials in connection strings.
  [/\b([a-z][a-z0-9+.-]{1,20}:\/\/)[^\s/@]{1,200}@/gi, "$1[redacted]@"],
  [/\beyJ[\w-]{5,2000}\.[\w-]{1,4000}\.[\w-]{0,1000}/g, "[redacted]"],
  [/\b(bearer|basic)\s+[\w.~+/=-]{8,}/gi, "$1 [redacted]"],
  [
    /((?:password|passwd|pwd|secret|token|api[_-]?key|apikey|authorization|cookie|session(?:[_-]?id)?)["']?\s{0,5}[:=]\s{0,5}["']?)(?!bearer\b|basic\b|\[redacted\])[^\s"',;&}]{1,500}/gi,
    "$1[redacted]",
  ],
  [/\b(?:sk|pk|rk|re|spm)_[A-Za-z0-9_-]{16,}/g, "[redacted]"],
  [/\b(?:gh[pousr]_|xox[abposr]-|AKIA)[A-Za-z0-9-]{12,}/g, "[redacted]"],
  [/[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}/g, "[email]"],
  [/\b(?:\d[ -]?){13,19}\b/g, "[number]"],
];

export function scrubText(value: string | undefined, max: number): string {
  if (!value) return "";
  // Bound the work first, then cut to the final length after redacting.
  let text = value.slice(0, max * 2).replace(/\u0000/g, "");
  for (const [pattern, replacement] of REDACTIONS) {
    text = text.replace(pattern, replacement);
  }
  return text.slice(0, max);
}

/** Drops credentials, query string and fragment. */
export function sanitizeUrl(value: string | undefined): string {
  if (!value) return "";
  const bare = value.slice(0, LIMITS.url * 2).split(/[?#]/)[0];
  return scrubText(bare.replace(/\/\/[^/@]*@/, "//"), LIMITS.url);
}

function clampInt(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.floor(value)));
}

export function clampTimestamp(
  value: string | number | undefined,
  now: Date
): Date {
  const time = value === undefined ? NaN : new Date(value).getTime();
  if (Number.isNaN(time) || time > now.getTime()) return now;
  return new Date(Math.max(time, now.getTime() - LIMITS.maxEventAgeMs));
}

export function normalizeEvents(
  payload: IngestPayload,
  now: Date = new Date()
): NormalizedEvent[] {
  return payload.events.map((event) => {
    const method = (event.method ?? "").toUpperCase();
    const status = event.statusCode;
    const statusCode =
      typeof status === "number" && status >= 100 && status <= 599
        ? Math.floor(status)
        : null;
    const url = sanitizeUrl(event.url);
    const safeMethod = /^[A-Z]{1,10}$/.test(method) ? method : "";
    const fallback =
      event.type === "request"
        ? `${safeMethod || "GET"} request failed${statusCode ? ` with ${statusCode}` : ""}`
        : "Unknown error";
    return {
      kind: event.type,
      level: event.level,
      message: scrubText(event.message, LIMITS.message) || fallback,
      stack: scrubText(event.stack, LIMITS.stack),
      url,
      method: safeMethod,
      statusCode,
      environment: scrubText(
        event.environment ?? payload.environment,
        LIMITS.environment
      ),
      release: scrubText(event.release ?? payload.release, LIMITS.release),
      occurredAt: clampTimestamp(event.timestamp, now),
      count: clampInt(event.count ?? 1, 1, LIMITS.eventCount),
    };
  });
}

export function clampTotal(payload: IngestPayload): number {
  return clampInt(payload.requests?.total ?? 0, 0, LIMITS.totalRequests);
}

/** Replaces ids and numbers so that occurrences of one problem look alike. */
function normalizeVolatile(value: string): string {
  return value
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "*")
    .replace(/\b(?=[a-z_]{0,40}\d)[a-z_]{0,10}[0-9a-f]{8,}\b/gi, "*")
    .replace(/\d+/g, "*");
}

function topFrame(stack: string): string {
  const frame = stack
    .split("\n")
    .map((line) => line.trim())
    .find((line) => /^at |@|:\d+:\d+/.test(line));
  return frame ? normalizeVolatile(frame) : "";
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value)
  );
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0")
  ).join("");
}

export function fingerprint(event: NormalizedEvent): Promise<string> {
  const parts =
    event.kind === "request"
      ? [
          event.kind,
          event.method,
          String(event.statusCode ?? 0),
          normalizeVolatile(event.url),
        ]
      : [event.kind, normalizeVolatile(event.message), topFrame(event.stack)];
  return sha256Hex(parts.join("\n"));
}

export function generateApiKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return `spm_${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

/** Failed share of reported requests, or null when the client reports no totals. */
export function failureRate(failed: number, total: number): number | null {
  if (total <= 0) return null;
  return Math.min(1, failed / total);
}

export interface StatRow {
  hour: Date;
  errors: number;
  failedRequests: number;
  totalRequests: number;
}

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

export function rangeWindow(range: Range, now: Date = new Date()) {
  const bucketMs = range === "24h" ? HOUR : DAY;
  const buckets = range === "24h" ? 24 : range === "7d" ? 7 : 30;
  const current = Math.floor(now.getTime() / bucketMs) * bucketMs;
  return { since: new Date(current - (buckets - 1) * bucketMs), bucketMs, buckets };
}

/** Zero-filled chart series (hourly for 24h, UTC days otherwise) and totals. */
export function buildSeries(rows: StatRow[], range: Range, now: Date = new Date()) {
  const { since, bucketMs, buckets } = rangeWindow(range, now);
  const series = Array.from({ length: buckets }, (_, i) => ({
    start: new Date(since.getTime() + i * bucketMs).toISOString(),
    errors: 0,
    failedRequests: 0,
    totalRequests: 0,
  }));
  const totals = { errors: 0, failedRequests: 0, totalRequests: 0 };
  for (const row of rows) {
    const slot = series[Math.floor((row.hour.getTime() - since.getTime()) / bucketMs)];
    if (!slot) continue;
    for (const key of ["errors", "failedRequests", "totalRequests"] as const) {
      slot[key] += row[key];
      totals[key] += row[key];
    }
  }
  return {
    series: series.map((s) => ({
      ...s,
      failureRate: failureRate(s.failedRequests, s.totalRequests),
    })),
    totals: {
      ...totals,
      failureRate: failureRate(totals.failedRequests, totals.totalRequests),
    },
  };
}

/** Draft title for a public incident. Deliberately contains no error details. */
export function incidentDraftTitle(kind: string, componentName?: string): string {
  const subject = kind === "request" ? "Failing requests" : "Elevated errors";
  return (componentName ? `${subject} affecting ${componentName}` : subject).slice(0, 160);
}
