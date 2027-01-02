import { test } from "node:test";
import assert from "node:assert/strict";
import {
  LIMITS,
  buildSeries,
  clampTotal,
  failureRate,
  fingerprint,
  generateApiKey,
  incidentDraftTitle,
  normalizeEvents,
  parsePayload,
  readBodyCapped,
  sanitizeUrl,
  scrubText,
  sha256Hex,
  sourceBucket,
} from "../src/lib/monitoring-core.ts";

const now = new Date("2026-03-10T12:30:00Z");

function events(input: unknown) {
  const parsed = parsePayload(input);
  assert.ok(parsed.ok);
  return normalizeEvents(parsed.payload, now);
}

test("scrubs secrets, emails and query strings from text", () => {
  const out = scrubText(
    "user jane.doe@example.com password=hunter2\nAuthorization: Bearer abc.def.ghij\n" +
      "at https://x.io/a.js?token=zzz:1:2 db postgres://u:pw@host/db key spm_0123456789abcdef0123",
    500
  );
  for (const leak of ["jane.doe", "hunter2", "abc.def", "zzz", "u:pw", "0123456789abcdef"]) {
    assert.ok(!out.includes(leak), `${leak} leaked: ${out}`);
  }
  assert.match(out, /a\.js:1:2/);
});

test("scrubs headers, multi word passwords, URL queries and path tokens", () => {
  const cases: [string, string][] = [
    ["Authorization: Token abcdef1234567890", "abcdef"],
    ["Cookie: a=111aaa; sid=222bbbSECRET", "222bbb"],
    ['{"cookie":"a=1; sid=SECRET"}', "SECRET"],
    ["GET https://x.io/cb?next=https://y.io&code=SECRET failed", "SECRET"],
    ["/api/reset?token=abc123&code=SECRET2", "SECRET2"],
    ["redirect to reset?code=SECRET3", "SECRET3"],
    ['{"password":"my secret pass"}', "secret pass"],
    ['{"password":"a\\"b SECRET"}', "SECRET"],
    ["password: correct horse battery", "battery"],
    ["/reset-password/9f8a7b6c5d4e3f2a1b0c", "9f8a7b6c"],
    ["/invite/123e4567-e89b-12d3-a456-426614174000/accept", "426614174000"],
  ];
  for (const [input, secret] of cases) {
    const out = scrubText(input, 500);
    assert.ok(!out.includes(secret), `${secret} leaked: ${out}`);
  }
  assert.equal(
    sanitizeUrl("https://x.io/reset-password/9f8a7b6c5d4e3f2a1b0c"),
    "https://x.io/reset-password/[redacted]"
  );
  for (const safe of ["/blog/announcing-our-2024-roadmap", "at f (https://x.io/assets/app.js:10:5)"]) {
    assert.equal(scrubText(safe, 500), safe);
  }
  assert.equal(scrubText("at f (https://x.io/a.js?v=3:10:5)", 500), "at f (https://x.io/a.js:10:5)");
});

test("scrubs stringified JSON, base64url path tokens and apostrophe queries", () => {
  const cases: [string, string][] = [
    [String.raw`{"body":"{\"token\":\"abc123SECRETxyz\"}"}`, "SECRET"],
    [String.raw`{\"password\":\"my \\\"quoted\\\" SECRET\"}`, "SECRET"],
    [String.raw`{\"authorization\":\"Token SECRET\"}`, "SECRET"],
    [String.raw`{\"api_key\":\"unterminatedSECRET`, "SECRET"],
    ["/reset-password/V1StGXR8_Z5jdHi6B-myTqp3_Lk9", "myTqp3"],
    ["open /reset-password/9f8a7b6c5d4e3f2a1b0c.", "9f8a7b6c"],
    ["https://x.io/s?name=O'Brien&code=SECRET9", "SECRET9"],
  ];
  for (const [input, secret] of cases) {
    const out = scrubText(input, 500);
    assert.ok(!out.includes(secret), `${secret} leaked: ${out}`);
  }
  assert.equal(
    scrubText(String.raw`{\"token\":\"abc\",\"page\":\"cart\"}`, 500),
    String.raw`{\"token\":\"[redacted]\",\"page\":\"cart\"}`
  );
  assert.equal(scrubText("GET 'https://x.io/s?a=1' failed", 500), "GET 'https://x.io/s' failed");
  for (const safe of ["/docs/Apple-iPhone-15-Pro-Max-Review", "/blog/s3-ec2-k8s-setup-guide."]) {
    assert.equal(scrubText(safe, 500), safe);
  }
});

test("scrubs queries with quoted lists, token arrays and objects", () => {
  const cases = [
    "GET /s?ids=('a')&code=SECRET failed",
    "GET /s?ids=('a'),('b')&code=SECRET",
    '{"token":["SECRET"]}',
    '{"token":["first","SECRET"]}',
    '{"tokens":["first","SECRET"]}',
    '{"password":["a]b","SECRET"]}',
    '{"secret":[\n  "first",\n  "SECRET"\n]}',
    '{"token":{"value":"SECRET"}}',
    String.raw`{\"token\":[\"first\",\"SECRET\"]}`,
    String.raw`{"body":"{\"secret\":[\"SECRET\"]}"}`,
    `token=${"a".repeat(600)}SECRET`,
  ];
  for (const input of cases) {
    const out = scrubText(input, 2000);
    assert.ok(!out.includes("SECRET"), `${input} leaked: ${out}`);
  }
  assert.equal(scrubText("fetch('/s?a=1').then failed", 500), "fetch('/s').then failed");
});

test("scrubs Telegram bot tokens and suffixed secret keys", () => {
  const token = `123456789:${"FakeToken_".repeat(4)}`;
  assert.equal(
    sanitizeUrl(`https://api.telegram.org/bot${token}/sendMessage`),
    "https://api.telegram.org/bot[redacted]/sendMessage"
  );
  assert.equal(scrubText(`bad token ${token} given`, 500), "bad token [redacted] given");
  for (const input of [
    "AWS_SECRET_ACCESS_KEY=FAKE/SECRET",
    "SECRET_KEY_BASE: FAKESECRET",
    '{"secretAccessKey":"FAKESECRET"}',
    "client_secret_value=FAKESECRET",
  ]) {
    assert.match(scrubText(input, 500), /\[redacted\]/, input);
    assert.ok(!/FAKE\/?SECRET/.test(scrubText(input, 500)), input);
  }
  const prose = "SecretsManagerException: secret not found";
  assert.equal(scrubText(prose, 500), prose);
});

test("keeps the character in parser errors", () => {
  for (const safe of [
    "Unexpected token: < in JSON at position 0",
    "Unexpected token: { in JSON",
    "Unexpected token: [ in JSON at position 0",
  ]) {
    assert.equal(scrubText(safe, 500), safe);
  }
});

test("redacts random path tokens and tokens after sensitive routes", () => {
  const cases = [
    // Random base64url that has no digit or few changes of character class.
    "/d/qHkTzRwLmNpXsVbYcJdF",
    "/d/aB-cDe_FgH-iJkLm_NoPq",
    "/reset/abcd1234efgh",
    "/reset-password/QWERTYUIOPASDFGH",
    "/verify/Abcdefghijkl",
    "/invite/x7k2m9qa",
    "/magic/zzzzZZZZzzzz/next",
    "/unsubscribe/user%40host",
    "/activate/AAAA1111",
  ];
  for (const input of cases) {
    assert.match(scrubText(input, 500), /^\/[a-z-]+\/\[redacted\](\/next)?$/, input);
  }
  for (const safe of [
    "/token/refresh",
    "/api/token/refresh_v2",
    "/verify/emailAddress",
    "/verify/email-address",
    "/reset/password-instructions",
    "/api/getUserAccountSettingsById",
    "/x/XMLHttpRequestAPIDocs",
    "/x/createPaymentIntentV2",
    "/assets/Inter-SemiBoldItalic.woff2",
    "/confirm/index.html",
  ]) {
    assert.equal(scrubText(safe, 500), safe);
  }
});

test("one invalid field does not reject the batch", () => {
  const out = events({
    release: 12,
    events: [{ message: "a", level: "warn" }, { message: "b", level: "nope", count: "x", url: {} }],
  });
  assert.deepEqual(
    out.map((e) => [e.level, e.release, e.count, e.url]),
    [["warning", "12", 1, ""], ["error", "12", 1, ""]]
  );
});

test("scrubbing long hostile input stays fast and capped", () => {
  const started = performance.now();
  for (const input of ["a".repeat(100_000), "eyJaaaaa".repeat(10_000), "a.".repeat(50_000), "/".repeat(100_000), 'password="'.repeat(10_000), "?a=:1".repeat(10_000), "token:[".repeat(10_000), "?a='".repeat(10_000) + ")".repeat(10_000), "/reset/".repeat(10_000)]) {
    assert.ok(scrubText(input, LIMITS.stack).length <= LIMITS.stack);
  }
  assert.ok(performance.now() - started < 2000);
});

test("URLs lose credentials, query and fragment", () => {
  assert.equal(
    sanitizeUrl("https://user:pw@api.example.com/v1/items?session=1#top"),
    "https://api.example.com/v1/items"
  );
});

test("rejects bad payloads and oversized batches", () => {
  assert.equal(parsePayload(null).ok, false);
  assert.equal(parsePayload({ events: "no" }).ok, false);
  const many = Array.from({ length: LIMITS.batchEvents + 1 }, () => ({ message: "x" }));
  assert.equal(parsePayload({ events: many }).ok, false);
});

test("clamps strings, timestamps and counters", () => {
  const [old, future] = events({
    events: [
      { message: "m".repeat(9000), timestamp: 0, count: 1e9, statusCode: 9999 },
      { message: "x", timestamp: "2999-01-01T00:00:00Z", count: -5 },
    ],
  });
  assert.equal(old.message.length, LIMITS.message);
  assert.equal(old.count, LIMITS.eventCount);
  assert.equal(old.statusCode, null);
  assert.equal(old.occurredAt.getTime(), now.getTime() - LIMITS.maxEventAgeMs);
  assert.equal(future.occurredAt.getTime(), now.getTime());
  assert.equal(future.count, 1);
  const parsed = parsePayload({ requests: { total: 1e12 } });
  assert.ok(parsed.ok);
  assert.equal(clampTotal(parsed.payload), LIMITS.totalRequests);
});

test("caps the body on actual bytes", async () => {
  const post = (body: string) => new Request("http://x", { method: "POST", body });
  assert.equal(await readBodyCapped(post("héllo"), 6), "héllo");
  assert.equal(await readBodyCapped(post("héllo"), 5), null);
  assert.equal(await readBodyCapped(post("x".repeat(LIMITS.bodyBytes + 1))), null);
});

test("fingerprints group repeats and separate different problems", async () => {
  const [a, b, c, d, e] = events({
    events: [
      { message: "Order 123 failed", stack: "Error\n    at pay (app.js:10:5)" },
      { message: "Order 987 failed", stack: "Error\n    at pay (app.js:11:9)" },
      { message: "Order 123 failed", stack: "Error\n    at refund (app.js:10:5)" },
      { type: "request", method: "get", url: "/users/1?x=1", statusCode: 500 },
      { type: "request", method: "GET", url: "/users/2", statusCode: 500 },
    ],
  });
  assert.equal(await fingerprint(a), await fingerprint(b));
  assert.notEqual(await fingerprint(a), await fingerprint(c));
  assert.equal(await fingerprint(d), await fingerprint(e));
});

test("API keys are random and stored as a digest", async () => {
  const key = generateApiKey();
  assert.match(key, /^spm_[0-9a-f]{48}$/);
  assert.notEqual(key, generateApiKey());
  assert.match(await sha256Hex(key), /^[0-9a-f]{64}$/);
});

test("failure rate and chart series", () => {
  assert.equal(failureRate(1, 0), null);
  assert.equal(failureRate(5, 2), 1);
  const row = (hour: string, failed: number, total: number) => ({
    hour: new Date(hour),
    errors: 1,
    failedRequests: failed,
    totalRequests: total,
  });
  const rows = [row("2026-03-10T12:00:00Z", 1, 10), row("2026-03-09T01:00:00Z", 2, 10)];
  const day = buildSeries(rows, "24h", now);
  assert.equal(day.series.length, 24);
  assert.equal(day.series[23].failureRate, 0.1);
  assert.equal(day.totals.errors, 1);
  const week = buildSeries(rows, "7d", now);
  assert.equal(week.series.length, 7);
  assert.equal(week.totals.failureRate, 0.15);
});

test("incident draft title carries no error details", () => {
  assert.equal(incidentDraftTitle("error", "API"), "Elevated errors affecting API");
  assert.equal(incidentDraftTitle("request"), "Failing requests");
});

test("source bucket groups senders without storing addresses", async () => {
  const bucket = (ip: string | null, project = "epj_1") => sourceBucket(ip, project);
  assert.equal(await bucket(null), "");
  assert.equal(await bucket(""), "");
  assert.match(await bucket("203.0.113.7"), /^[0-9a-f]{4}$/);
  assert.notEqual(await bucket("203.0.113.7"), await bucket("203.0.113.8"));
  assert.notEqual(await bucket("203.0.113.7"), await bucket("203.0.113.7", "epj_2"));
  assert.equal(await bucket("::ffff:203.0.113.7"), await bucket("203.0.113.7"));
  assert.equal(await bucket("0:0:0:0:0:FFFF:cb00:7107"), await bucket("203.0.113.7"));
  // Same /64, however it is written.
  assert.equal(await bucket("2001:db8::1"), await bucket("2001:0DB8:0:0:ffff:ffff:ffff:ffff"));
  assert.equal(await bucket("2001:db8:1:2::"), await bucket("2001:db8:1:2:3:4:5:6"));
  assert.notEqual(await bucket("2001:db8:1:2::1"), await bucket("2001:db8:1:3::1"));
});