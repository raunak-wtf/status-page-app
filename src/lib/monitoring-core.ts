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
  // Share of the cap that ignored and repeated issues cannot be evicted from.
  protectedGroups: 400,
  // Most of that share one sender's repeated issues can take.
  protectedPerSource: 100,
  // Unprotected issues kept for being the most recently seen, whoever sent them.
  recentSlots: 50,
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

// Numbers become text, anything else unusable is ignored.
const optionalText = z
  .union([z.string(), z.number().finite().transform(String)])
  .optional()
  .catch(undefined);

const eventSchema = z.object({
  type: z.enum(["error", "request"]).default("error").catch("error"),
  level: z
    .preprocess(
      (v) => (v === "warn" ? "warning" : v),
      z.enum(["fatal", "error", "warning"]).default("error")
    )
    .catch("error"),
  message: optionalText,
  stack: optionalText,
  url: optionalText,
  method: optionalText,
  statusCode: z.number().finite().nullish().catch(undefined),
  environment: optionalText,
  release: optionalText,
  timestamp: z.union([z.string(), z.number()]).optional().catch(undefined),
  count: z.number().finite().optional().catch(undefined),
});

const payloadSchema = z.object({
  key: z.string().max(100).optional(),
  environment: optionalText,
  release: optionalText,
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

// Quantifiers are bounded, or end the pattern, so hostile input cannot cause
// quadratic backtracking.

// A query or fragment runs to whitespace or a quote, but keeps a stack frame's :line:column.
// encodeURIComponent leaves apostrophes and parentheses, so an apostrophe does not end the
// query while another &name= still follows it.
const QUOTE_END = String.raw`'(?![^\s"'<>),;\]}])(?![^\s"<>]{0,2000}&[\w.%[\]-]{0,100}=)`;
const QUERY_TAIL = String.raw`(?:[^\s"'<>]|(?!${QUOTE_END})')*?(?=(?::\d{1,10}){1,2}(?:[)\s"']|$)|[\s"<>]|${QUOTE_END}|$)`;
// "secret" may carry a suffix, as in AWS_SECRET_ACCESS_KEY or SECRET_KEY_BASE.
const PASSWORD_KEYS =
  "password|passwd|pwd|passphrase|secret(?:[_-]?(?:access[_-]?)?key(?:[_-]?base)?|[_-]?value)?";
const TOKEN_KEYS = "token|api[_-]?key|apikey|session(?:[_-]?id)?";
// The key name, an optional closing quote (possibly escaped, as in stringified JSON) and the separator.
const SEPARATOR = String.raw`\\{0,7}["']?\s{0,5}[:=]\s{0,5}`;
// What has to follow a bracket for it to hold a value, so "Unexpected token: [ in JSON" stays.
const CONTENT = String.raw`(?=\s{0,20}(?:\\{0,7}["']|[\[{]|[\w.~+/=-]{6}))`;

const REDACTIONS: [RegExp, string][] = [
  // Header style values can hold several words and semicolons: drop the whole line.
  [
    /((?:authorization|cookie|x-api-key)\\{0,7}["']?\s{0,5}[:=]\s{0,5})(?!\[redacted\])[^\r\n]+/gi,
    "$1[redacted]",
  ],
  // Query strings and fragments of absolute and relative URLs.
  [new RegExp(String.raw`(\/[^\s?#"'<>]{0,1000})[?#]${QUERY_TAIL}`, "g"), "$1"],
  [new RegExp(String.raw`[?#](?=[\w.%[\]-]{1,100}=)${QUERY_TAIL}`, "g"), ""],
  // Credentials in connection strings.
  [/\b([a-z][a-z0-9+.-]{1,20}:\/\/)[^\s/@]{1,200}@/gi, "$1[redacted]@"],
  [/\beyJ[\w-]{5,2000}\.[\w-]{1,4000}\.[\w-]{0,1000}/g, "[redacted]"],
  [/\b(bearer|basic)\s+[\w.~+/=-]{8,}/gi, "$1 [redacted]"],
  // Arrays and objects: drop from the bracket through the line on which it first closes.
  [
    new RegExp(
      String.raw`((?:${PASSWORD_KEYS}|${TOKEN_KEYS})s?${SEPARATOR})(?:\[(?!redacted\])${CONTENT}[^\]]{0,2000}|\{${CONTENT}[^}]{0,2000})[^\r\n]*`,
      "gi"
    ),
    "$1[redacted]",
  ],
  // Escaped quotes: the value ends at a quote escaped to the same depth.
  [
    new RegExp(
      String.raw`((?:${PASSWORD_KEYS}|${TOKEN_KEYS})${SEPARATOR})(\\{1,7}["'])[^\r\n]*?((?<!\\)\2|(?=[\r\n])|$)`,
      "gi"
    ),
    "$1$2[redacted]$3",
  ],
  // Quoted values, including ones with spaces.
  [
    new RegExp(
      String.raw`((?:${PASSWORD_KEYS}|${TOKEN_KEYS})${SEPARATOR})(["'])(?:\\[^\r\n]|(?!\2)[^\\\r\n])*(\2)?`,
      "gi"
    ),
    "$1$2[redacted]$3",
  ],
  // Unquoted passwords may contain spaces, unquoted tokens do not.
  [
    new RegExp(
      String.raw`((?:${PASSWORD_KEYS})${SEPARATOR})(?![\s"']|\\{1,7}["']|\[redacted\])[^&\r\n]+`,
      "gi"
    ),
    "$1[redacted]",
  ],
  [
    new RegExp(
      String.raw`((?:${TOKEN_KEYS})${SEPARATOR})(?!bearer\b|basic\b|\\{1,7}["']|\[redacted\])[^\s"',;&}]{2,}`,
      "gi"
    ),
    "$1[redacted]",
  ],
  // Telegram bot tokens, alone or in a /bot<token>/ path.
  [/\b(bot)?\d{6,15}:[A-Za-z0-9_-]{30,100}/g, "$1[redacted]"],
  [/\b(?:sk|pk|rk|re|spm)_[A-Za-z0-9_-]{16,}/g, "[redacted]"],
  [/\b(?:gh[pousr]_|xox[abposr]-|AKIA)[A-Za-z0-9-]{12,}/g, "[redacted]"],
  [/[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}/g, "[email]"],
  [/\b(?:\d[ -]?){13,19}\b/g, "[number]"],
];

const PATH_SEGMENT = /\/([A-Za-z0-9_~=-]{16,500})(?=[/\s?#:;)\]}<>"',]|\.(?![A-Za-z0-9])|$)/g;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// A segment of 8 or more characters after these is a token, unless it is lowercase words.
const SENSITIVE_SEGMENT =
  /(?<=\/(?:reset|password|reset[-_]password|password[-_]reset|verify|verify[-_]email|invite|invitation|token|magic|magic[-_]link|confirm|unsubscribe|activate)\/)[A-Za-z0-9_~=%+-]{8,500}(?=[/\s?#:;)\]}<>"',]|\.(?![A-Za-z0-9])|$)/gi;
// Route names after those: lowercase words, with an optional version such as refresh_v2.
const SLUG = /^[a-z]+(?:[-_][a-z]+)*(?:[-_]v\d{1,2})?$/;
const CAMEL_CASE = /^[a-z]+(?:[A-Z][a-z]+)+$/;

/**
 * True for camelCase or Capitalised names: at least half of the characters are in years or in
 * words of three or more letters with a vowel, and the pieces are long. Random base64 breaks
 * into pieces of about two characters.
 */
function isWords(value: string): boolean {
  if (!/[a-z]/.test(value) || !/[A-Z]/.test(value)) return false;
  const pieces = value.match(/[A-Z]?[a-z]+|[A-Z]+(?![a-z])|\d+/g) ?? [];
  const length = value.replace(/[^A-Za-z0-9]/g, "").length;
  let inWords = 0;
  for (const piece of pieces) {
    const word = piece.length >= 3 && /[a-z]/.test(piece) && /[aeiouy]/i.test(piece);
    if (word || /^\d{4}$/.test(piece)) {
      inWords += piece.length;
    }
  }
  return inWords * 2 >= length && length >= pieces.length * 2.6;
}

/** Tells random ids and tokens in a path apart from readable slugs. */
function isOpaque(segment: string): boolean {
  if (UUID.test(segment)) return true;
  // Mixed case without recognisable words.
  if (segment.length >= 16 && /[a-z]/.test(segment) && /[A-Z]/.test(segment) && !isWords(segment)) {
    return true;
  }
  return segment
    .split(/[-_]/)
    .some(
      (part) =>
        (part.length >= 32 || (part.length >= 12 && /\d/.test(part) && /[a-z]/i.test(part))) &&
        !isWords(part)
    );
}

export function scrubText(value: string | undefined, max: number): string {
  if (!value) return "";
  // Bound the work first, then cut to the final length after redacting.
  let text = value.slice(0, max * 2).replace(/\u0000/g, "");
  for (const [pattern, replacement] of REDACTIONS) {
    text = text.replace(pattern, replacement);
  }
  text = text.replace(SENSITIVE_SEGMENT, (segment) =>
    SLUG.test(segment) || (CAMEL_CASE.test(segment) && isWords(segment)) ? segment : "[redacted]"
  );
  text = text.replace(PATH_SEGMENT, (match, segment: string) =>
    isOpaque(segment) ? "/[redacted]" : match
  );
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

/** IPv4 as is (also when IPv4-mapped), IPv6 reduced to its /64. */
function ipPrefix(ip: string): string {
  let address = ip.trim().toLowerCase().split("%")[0];
  if (!address.includes(":")) return address;
  const v4 = address.match(/(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const [a, b, c, d] = v4.slice(1).map(Number);
    address =
      address.slice(0, v4.index) +
      `${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const [head, tail] = address.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const zeros =
    tail === undefined ? [] : Array<string>(Math.max(0, 8 - left.length - right.length)).fill("0");
  const groups = [...left, ...zeros, ...right].map((group) => parseInt(group, 16) || 0);
  if (groups.slice(0, 5).every((g) => g === 0) && groups[5] === 0xffff) {
    return [groups[6] >> 8, groups[6] & 255, groups[7] >> 8, groups[7] & 255].join(".");
  }
  return groups.slice(0, 4).map((g) => g.toString(16)).join(":");
}

/**
 * Groups senders for fair eviction. Only 16 bits of the hash are kept, so each
 * value matches a huge number of addresses and cannot be traced back to one.
 */
export async function sourceBucket(ip: string | null, projectId: string): Promise<string> {
  if (!ip) return "";
  return (await sha256Hex(`${projectId}\n${ipPrefix(ip)}`)).slice(0, 4);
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
