"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Send } from "lucide-react";
import type { ConfirmDialogOptions } from "@/components/ui/ConfirmDialog";

type Provider = "telegram" | "slack";

interface IntegrationView {
  provider: Provider;
  hint: string;
  enabled: boolean;
  lastError: string | null;
  lastSentAt: string | null;
}

type Integrations = Partial<Record<Provider, IntegrationView>>;

const CARDS: {
  provider: Provider;
  title: string;
  steps: string[];
  fields: {
    name: string;
    label: string;
    type: string;
    placeholder: string;
  }[];
}[] = [
  {
    provider: "telegram",
    title: "Telegram",
    steps: [
      "Message @BotFather in Telegram, run /newbot and copy the bot token.",
      "Add the bot to your group, or to your channel as an administrator.",
      "Enter the chat ID (for example -1001234567890) or a public @channelname.",
    ],
    fields: [
      {
        name: "botToken",
        label: "Bot token",
        type: "password",
        placeholder: "123456789:AA...",
      },
      {
        name: "chatId",
        label: "Chat ID",
        type: "text",
        placeholder: "@yourchannel or -1001234567890",
      },
    ],
  },
  {
    provider: "slack",
    title: "Slack",
    steps: [
      "Create a Slack app at api.slack.com/apps and turn on Incoming Webhooks.",
      "Add a new webhook to the workspace and pick the channel.",
      "Paste the webhook URL below.",
    ],
    fields: [
      {
        name: "webhookUrl",
        label: "Webhook URL",
        type: "password",
        placeholder: "https://hooks.slack.com/services/...",
      },
    ],
  },
];

async function errorFrom(res: Response, fallback: string): Promise<string> {
  const body = await res.json().catch(() => null);
  return body?.error || fallback;
}

export function IntegrationsSettingsSection({
  pageId,
  onConfirm,
  onNotify,
}: {
  pageId: string;
  onConfirm: (opts: ConfirmDialogOptions) => void;
  onNotify: (msg: string, type?: "success" | "error") => void;
}) {
  const endpoint = `/api/admin/pages/${pageId}/integrations`;
  const [integrations, setIntegrations] = useState<Integrations>({});
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [forms, setForms] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(endpoint, { cache: "no-store" });
      if (!res.ok) throw new Error("load failed");
      const body: { integrations: IntegrationView[] } = await res.json();
      setIntegrations(
        Object.fromEntries(body.integrations.map((i) => [i.provider, i]))
      );
      setLoadFailed(false);
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, [endpoint]);

  useEffect(() => {
    void load();
  }, [load]);

  /** Applies `next` immediately and restores the previous value on failure. */
  async function optimistic(
    provider: Provider,
    next: IntegrationView | undefined,
    request: () => Promise<Response>,
    successMessage: string,
    errorMessage: string
  ): Promise<boolean> {
    const previous = integrations[provider];
    const set = (value: IntegrationView | undefined) =>
      setIntegrations((prev) => ({ ...prev, [provider]: value }));

    set(next);
    try {
      const res = await request();
      if (!res.ok) {
        set(previous);
        onNotify(await errorFrom(res, errorMessage), "error");
        return false;
      }
      const body = await res.json();
      if (body.integration) set(body.integration);
      onNotify(successMessage);
      return true;
    } catch {
      set(previous);
      onNotify(errorMessage, "error");
      return false;
    }
  }

  function put(payload: Record<string, unknown>) {
    return fetch(endpoint, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  }

  async function save(
    e: React.FormEvent,
    provider: Provider,
    fields: { name: string }[]
  ) {
    e.preventDefault();
    const payload = Object.fromEntries(
      fields.map((f) => [f.name, (forms[f.name] ?? "").trim()])
    );
    setBusy(`${provider}:save`);
    const saved = await optimistic(
      provider,
      {
        provider,
        hint: "Saving...",
        enabled: true,
        lastError: null,
        lastSentAt: null,
      },
      () => put({ provider, ...payload }),
      "Integration saved",
      "Failed to save integration"
    );
    if (saved) {
      setForms((prev) => ({
        ...prev,
        ...Object.fromEntries(fields.map((f) => [f.name, ""])),
      }));
    }
    setBusy(null);
  }

  async function sendTest(provider: Provider) {
    setBusy(`${provider}:test`);
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider }),
      });
      if (res.ok) onNotify("Test message sent");
      else onNotify(await errorFrom(res, "Test message failed"), "error");
      await load();
    } catch {
      onNotify("Test message failed", "error");
    } finally {
      setBusy(null);
    }
  }

  function disconnect(provider: Provider, title: string) {
    onConfirm({
      title: `Disconnect ${title}?`,
      description: `Updates will stop posting to ${title} and the saved credentials will be deleted.`,
      confirmLabel: "Disconnect",
      variant: "danger",
      onConfirm: async () => {
        await optimistic(
          provider,
          undefined,
          () =>
            fetch(`${endpoint}?provider=${provider}`, { method: "DELETE" }),
          `${title} disconnected`,
          `Failed to disconnect ${title}`
        );
      },
    });
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-white">Integrations</h2>
        <p className="mt-1 text-sm text-zinc-500">
          Post incident, maintenance and notice updates to Telegram and Slack.
          Updates are sent when &quot;notify subscribers&quot; is on, for every
          component.
        </p>
      </div>

      {loading ? (
        <div className="flex justify-center p-6 text-zinc-500">
          <Loader2 className="h-4 w-4 animate-spin" />
        </div>
      ) : loadFailed ? (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-xs text-red-300">
          Could not load integrations.{" "}
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              void load();
            }}
            className="underline cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : (
        CARDS.map((card) => {
          const current = integrations[card.provider];
          return (
            <div
              key={card.provider}
              className="rounded-xl border border-[#1f1f1f] bg-[#0a0a0a] p-6 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold text-white">
                    {card.title}
                  </h3>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-medium uppercase ${
                      current?.enabled
                        ? "bg-[#1CD86A]/10 text-[#1CD86A]"
                        : "bg-[#141414] text-zinc-400"
                    }`}
                  >
                    {!current
                      ? "Not connected"
                      : current.enabled
                        ? "Enabled"
                        : "Disabled"}
                  </span>
                </div>
                {current && (
                  <label className="flex items-center gap-2 text-xs text-zinc-300">
                    <input
                      type="checkbox"
                      checked={current.enabled}
                      disabled={busy !== null}
                      onChange={(e) => {
                        const enabled = e.target.checked;
                        void optimistic(
                          card.provider,
                          { ...current, enabled },
                          () => put({ provider: card.provider, enabled }),
                          enabled
                            ? `${card.title} enabled`
                            : `${card.title} disabled`,
                          `Failed to update ${card.title}`
                        );
                      }}
                    />
                    Post updates
                  </label>
                )}
              </div>

              <ol className="list-decimal space-y-1 pl-4 text-xs text-zinc-500">
                {card.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>

              {current && (
                <div className="space-y-1 text-xs">
                  <p className="font-mono text-zinc-300">{current.hint}</p>
                  {current.lastSentAt && (
                    <p className="text-zinc-500">
                      Last sent{" "}
                      {new Date(current.lastSentAt).toLocaleString("en-US")}
                    </p>
                  )}
                  {current.lastError && (
                    <p className="text-red-400">{current.lastError}</p>
                  )}
                </div>
              )}

              <form
                onSubmit={(e) => save(e, card.provider, card.fields)}
                className="space-y-3"
              >
                {card.fields.map((field) => (
                  <div key={field.name}>
                    <label
                      htmlFor={`integration-${field.name}`}
                      className="block text-xs font-medium text-zinc-300 mb-1"
                    >
                      {field.label}
                    </label>
                    <input
                      id={`integration-${field.name}`}
                      type={field.type}
                      required
                      autoComplete="off"
                      value={forms[field.name] ?? ""}
                      onChange={(e) =>
                        setForms((prev) => ({
                          ...prev,
                          [field.name]: e.target.value,
                        }))
                      }
                      placeholder={field.placeholder}
                      className="w-full rounded-lg border border-[#262626] px-3 py-2 text-xs"
                    />
                  </div>
                ))}
                <div className="flex flex-wrap items-center justify-end gap-2">
                  {current && (
                    <>
                      <button
                        type="button"
                        disabled={busy !== null}
                        onClick={() => disconnect(card.provider, card.title)}
                        className="rounded-lg px-3 py-2 text-xs font-medium text-zinc-400 hover:text-red-400 cursor-pointer disabled:opacity-50"
                      >
                        Disconnect
                      </button>
                      <button
                        type="button"
                        disabled={busy !== null}
                        onClick={() => sendTest(card.provider)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#262626] px-3 py-2 text-xs font-medium text-zinc-300 hover:bg-[#121212] cursor-pointer disabled:opacity-50"
                      >
                        {busy === `${card.provider}:test` ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Send className="h-3.5 w-3.5" />
                        )}
                        Send test
                      </button>
                    </>
                  )}
                  <button
                    type="submit"
                    disabled={busy !== null}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#1CD86A] px-3.5 py-2 text-xs font-medium text-black hover:bg-[#19c460] cursor-pointer disabled:opacity-50"
                  >
                    {busy === `${card.provider}:save` && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    )}
                    {current ? "Replace" : "Save"}
                  </button>
                </div>
              </form>
            </div>
          );
        })
      )}
    </div>
  );
}
