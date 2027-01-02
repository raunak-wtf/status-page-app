// Telegram and Slack formatting, validation and sending.
// This module has no project imports so it can run under `node --test`.

export type IntegrationProvider = "telegram" | "slack";

export type IntegrationConfig =
  | { provider: "telegram"; botToken: string; chatId: string }
  | { provider: "slack"; webhookUrl: string };

export interface IntegrationMessage {
  pageName: string;
  type: string;
  title: string;
  status: string;
  message: string;
  componentNames: string[];
  url: string;
}

export type SendResult = { ok: true } | { ok: false; error: string };

export const TELEGRAM_MAX_LENGTH = 4096;
export const SLACK_MAX_LENGTH = 4000;
const SEND_TIMEOUT_MS = 8000;

const BOT_TOKEN_PATTERN = /^\d{5,20}:[A-Za-z0-9_-]{30,100}$/;
const CHAT_ID_PATTERN = /^(-?\d{1,20}|@[A-Za-z][A-Za-z0-9_]{3,31})$/;
const SLACK_PREFIX = "https://hooks.slack.com/services/";
const SLACK_PATH_PATTERN =
  /^\/services\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+$/;

export function isValidTelegramToken(token: string): boolean {
  return BOT_TOKEN_PATTERN.test(token);
}

export function isValidTelegramChatId(chatId: string): boolean {
  return CHAT_ID_PATTERN.test(chatId);
}

export function isValidSlackWebhookUrl(value: string): boolean {
  if (!value.startsWith(SLACK_PREFIX)) return false;
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      url.hostname === "hooks.slack.com" &&
      !url.port &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      SLACK_PATH_PATTERN.test(url.pathname)
    );
  } catch {
    return false;
  }
}

/** Non-sensitive label that is safe to return to the admin UI. */
export function integrationHint(config: IntegrationConfig): string {
  if (config.provider === "telegram") {
    return `Chat ${config.chatId}, token ••••${config.botToken.slice(-4)}`;
  }
  return `hooks.slack.com/services/••••${config.webhookUrl.slice(-4)}`;
}

function truncate(value: string, max: number): string {
  if (value.length <= max) return value;
  if (max <= 0) return "";
  // Do not cut a surrogate pair in half.
  return `${value.slice(0, max - 1).replace(/[\uD800-\uDBFF]$/, "")}…`;
}

export function escapeSlack(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function humanize(value: string): string {
  const words = value.replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function formatMessage(
  input: IntegrationMessage,
  maxLength: number,
  escape: (value: string) => string
): string {
  const header = [
    `${input.pageName}: ${humanize(input.type)} update`,
    input.title,
    `Status: ${humanize(input.status)}`,
  ];
  if (input.componentNames.length > 0) {
    header.push(`Affected: ${input.componentNames.join(", ")}`);
  }

  const head = truncate(escape(header.join("\n")), Math.floor(maxLength / 2));
  const footer = escape(input.url);
  // Four characters are used by the two blank lines.
  const room = maxLength - head.length - footer.length - 4;

  // Truncate before escaping so an entity such as &amp; is never split.
  let keep = Math.min(input.message.length, room);
  let body = escape(truncate(input.message, keep));
  while (body.length > room && keep > 0) {
    // Shrink in proportion to the escaping overhead, by at least one character.
    keep = Math.min(keep - 1, Math.floor((keep * room) / body.length));
    body = escape(truncate(input.message, keep));
  }

  return `${head}\n\n${body}\n\n${footer}`;
}

/** Plain text (no parse_mode), so no escaping is needed. */
export function formatTelegramMessage(input: IntegrationMessage): string {
  return formatMessage(input, TELEGRAM_MAX_LENGTH, (value) => value);
}

export function formatSlackMessage(input: IntegrationMessage): string {
  return formatMessage(input, SLACK_MAX_LENGTH, escapeSlack);
}

function redact(value: string, secrets: string[]): string {
  let out = value;
  for (const secret of secrets) {
    if (secret) out = out.split(secret).join("[redacted]");
  }
  return truncate(out, 200);
}

async function postJson(
  service: string,
  url: string,
  body: unknown,
  secrets: string[],
  fetchImpl: typeof fetch
): Promise<SendResult> {
  try {
    const res = await fetchImpl(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      // Never follow redirects. Workers reject "error" without a compatibility
      // flag, so a 3xx is returned here and treated as a failure below.
      redirect: "manual",
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    if (res.ok) return { ok: true };

    let detail = "";
    try {
      const text = await res.text();
      try {
        detail = JSON.parse(text).description ?? "";
      } catch {
        detail = text;
      }
    } catch {
      // The status code alone is enough.
    }
    return {
      ok: false,
      error: redact(
        `${service} returned HTTP ${res.status}${detail ? `: ${detail}` : ""}`,
        secrets
      ),
    };
  } catch {
    // The thrown message can contain the request URL, so it is not reused.
    return { ok: false, error: `Request to ${service} failed or timed out` };
  }
}

export async function sendIntegrationText(
  config: IntegrationConfig,
  text: string,
  fetchImpl: typeof fetch = fetch
): Promise<SendResult> {
  if (config.provider === "telegram") {
    if (
      !isValidTelegramToken(config.botToken) ||
      !isValidTelegramChatId(config.chatId)
    ) {
      return { ok: false, error: "Invalid Telegram configuration" };
    }
    return postJson(
      "Telegram",
      `https://api.telegram.org/bot${config.botToken}/sendMessage`,
      {
        chat_id: config.chatId,
        text: truncate(text, TELEGRAM_MAX_LENGTH),
        link_preview_options: { is_disabled: true },
      },
      [config.botToken],
      fetchImpl
    );
  }

  if (!isValidSlackWebhookUrl(config.webhookUrl)) {
    return { ok: false, error: "Invalid Slack webhook URL" };
  }
  return postJson(
    "Slack",
    config.webhookUrl,
    { text },
    [config.webhookUrl, new URL(config.webhookUrl).pathname],
    fetchImpl
  );
}

export function sendIntegrationMessage(
  config: IntegrationConfig,
  message: IntegrationMessage,
  fetchImpl: typeof fetch = fetch
): Promise<SendResult> {
  const text =
    config.provider === "telegram"
      ? formatTelegramMessage(message)
      : formatSlackMessage(message);
  return sendIntegrationText(config, text, fetchImpl);
}
