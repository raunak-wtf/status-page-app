import { test } from "node:test";
import assert from "node:assert/strict";
import {
  formatSlackMessage,
  formatTelegramMessage,
  integrationHint,
  isValidSlackWebhookUrl,
  isValidTelegramChatId,
  isValidTelegramToken,
  sendIntegrationMessage,
  sendIntegrationText,
  SLACK_MAX_LENGTH,
  TELEGRAM_MAX_LENGTH,
} from "../src/lib/integrations.ts";

const TOKEN = `123456789:${"a".repeat(35)}`;
const WEBHOOK = "https://hooks.slack.com/services/T000/B000/XXXXXXXXXXXX";

const message = {
  pageName: "Acme <Status>",
  type: "incident",
  title: "API & DB <!channel>",
  status: "in_progress",
  message: "Looking into it",
  componentNames: ["API", "Database"],
  url: "https://status.example.com/s/acme/incidents/inc_1",
};

function stubFetch(respond: () => Response) {
  const calls: { url: string; init: RequestInit }[] = [];
  const impl = (async (url: unknown, init?: RequestInit) => {
    calls.push({ url: String(url), init: init! });
    return respond();
  }) as typeof fetch;
  return { calls, impl };
}

test("formats plain text for Telegram", () => {
  const text = formatTelegramMessage(message);
  assert.ok(text.includes("API & DB <!channel>"));
  assert.ok(text.includes("Status: In progress"));
  assert.ok(text.includes("Affected: API, Database"));
  assert.ok(text.endsWith(message.url));
});

test("escapes user text for Slack", () => {
  const text = formatSlackMessage(message);
  assert.ok(text.includes("API &amp; DB &lt;!channel&gt;"));
  assert.ok(!text.includes("<"));
});

test("truncates long messages and keeps the link", () => {
  const long = { ...message, message: "&😀".repeat(5000) };
  for (const [format, max] of [
    [formatTelegramMessage, TELEGRAM_MAX_LENGTH],
    [formatSlackMessage, SLACK_MAX_LENGTH],
  ] as const) {
    const text = format(long);
    assert.ok(text.length <= max);
    assert.ok(text.endsWith(message.url));
    assert.ok(text.includes("…"));
    assert.ok(text.isWellFormed());
    assert.doesNotMatch(text, /&(a|am|amp)?…/);
  }
});

test("validates Telegram tokens and chat ids", () => {
  assert.ok(isValidTelegramToken(TOKEN));
  assert.ok(!isValidTelegramToken("123:short"));
  assert.ok(!isValidTelegramToken(`${TOKEN}/../getMe`));
  assert.ok(isValidTelegramChatId("-1001234567890"));
  assert.ok(isValidTelegramChatId("@mychannel"));
  assert.ok(!isValidTelegramChatId("my channel"));
});

test("accepts only Slack incoming webhook URLs", () => {
  assert.ok(isValidSlackWebhookUrl(WEBHOOK));
  for (const url of [
    "http://hooks.slack.com/services/T/B/X",
    "https://hooks.slack.com.evil.com/services/T/B/X",
    "https://evil.com/services/T/B/X",
    "https://user@hooks.slack.com/services/T/B/X",
    "https://hooks.slack.com:8443/services/T/B/X",
    "https://hooks.slack.com/services/../../api",
    "https://hooks.slack.com/services/T/B/X?next=1",
    "https://127.0.0.1/services/T/B/X",
  ]) {
    assert.ok(!isValidSlackWebhookUrl(url), url);
  }
});

test("hints do not expose secrets", () => {
  const telegram = integrationHint({
    provider: "telegram",
    botToken: TOKEN,
    chatId: "@acme",
  });
  assert.ok(!telegram.includes(TOKEN));
  const slack = integrationHint({ provider: "slack", webhookUrl: WEBHOOK });
  assert.ok(!slack.includes(WEBHOOK));
  assert.ok(!slack.includes("T000"));
});

test("posts to the fixed Telegram host without following redirects", async () => {
  const { calls, impl } = stubFetch(() => new Response("{}"));
  const result = await sendIntegrationMessage(
    { provider: "telegram", botToken: TOKEN, chatId: "@acme" },
    message,
    impl
  );
  assert.deepEqual(result, { ok: true });
  assert.equal(calls[0].url, `https://api.telegram.org/bot${TOKEN}/sendMessage`);
  assert.equal(calls[0].init.redirect, "manual");
  assert.ok(calls[0].init.signal);
  assert.equal(JSON.parse(String(calls[0].init.body)).chat_id, "@acme");
});

test("posts to Slack", async () => {
  const { calls, impl } = stubFetch(() => new Response("ok"));
  const result = await sendIntegrationMessage(
    { provider: "slack", webhookUrl: WEBHOOK },
    message,
    impl
  );
  assert.deepEqual(result, { ok: true });
  assert.equal(calls[0].url, WEBHOOK);
  assert.equal(
    JSON.parse(String(calls[0].init.body)).text,
    formatSlackMessage(message)
  );
});

test("does not call fetch for an invalid configuration", async () => {
  const { calls, impl } = stubFetch(() => new Response("ok"));
  const result = await sendIntegrationText(
    { provider: "slack", webhookUrl: "https://evil.com/services/T/B/X" },
    "hi",
    impl
  );
  assert.equal(result.ok, false);
  assert.equal(calls.length, 0);
});

test("errors never contain the token or webhook URL", async () => {
  const config = { provider: "slack", webhookUrl: WEBHOOK } as const;
  const failures = [
    () => new Response(`bad ${WEBHOOK}`, { status: 404 }),
    () => new Response(null, { status: 302 }),
    () => {
      throw new Error(`connect failed ${WEBHOOK}`);
    },
  ];
  for (const respond of failures) {
    const result = await sendIntegrationText(config, "hi", stubFetch(respond).impl);
    assert.ok(!result.ok);
    assert.ok(!result.error.includes("T000"), result.error);
  }

  const telegram = await sendIntegrationText(
    { provider: "telegram", botToken: TOKEN, chatId: "1" },
    "hi",
    stubFetch(
      () =>
        new Response(JSON.stringify({ description: `no bot ${TOKEN}` }), {
          status: 401,
        })
    ).impl
  );
  assert.ok(!telegram.ok);
  assert.ok(!telegram.error.includes(TOKEN));
});
