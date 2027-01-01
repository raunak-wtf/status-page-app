"use client";

import { useState } from "react";
import { Check, Copy, Mail, Rss, Webhook, X, Loader2 } from "lucide-react";

export function SubscribeModal({
  pageSlug,
  pageName,
  appUrl,
  allowEmail,
  allowRss,
  allowWebhook,
  components,
  isDark,
  onClose,
}: {
  pageSlug: string;
  pageName: string;
  appUrl: string;
  allowEmail: boolean;
  allowRss: boolean;
  allowWebhook: boolean;
  components: { id: string; name: string }[];
  isDark: boolean;
  onClose: () => void;
}) {
  const defaultTab = allowEmail ? "email" : allowRss ? "rss" : "webhook";
  const [tab, setTab] = useState<"email" | "rss" | "webhook">(defaultTab);
  const [endpoint, setEndpoint] = useState("");
  const [scope, setScope] = useState<"all" | "specific">("all");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [resultMsg, setResultMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedRss, setCopiedRss] = useState(false);

  const rssUrl = `${appUrl}/s/${pageSlug}/rss.xml`;

  function toggleComp(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setResultMsg(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/public/${pageSlug}/subscribe`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channel: tab === "webhook" ? "webhook" : "email",
          endpoint,
          allComponents: scope === "all",
          componentIds: scope === "specific" ? selectedIds : [],
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Subscription failed");
        return;
      }
      setResultMsg(data.message || "Subscribed successfully!");
      setEndpoint("");
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  const cardBg = isDark
    ? "bg-[#141416] border-zinc-800 text-zinc-100"
    : "bg-white border-zinc-200 text-zinc-900";
  const inputBg = isDark
    ? "bg-zinc-950 border-zinc-700 text-zinc-100 placeholder:text-zinc-500"
    : "bg-white border-zinc-300 text-zinc-900 placeholder:text-zinc-400";
  const subtleText = isDark ? "text-zinc-400" : "text-zinc-500";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div
        className={`w-full max-w-lg rounded-2xl border p-6 shadow-2xl ${cardBg}`}
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-semibold">Subscribe to updates</h2>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-zinc-400 hover:text-zinc-200 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Channel tabs */}
        <div
          className={`flex items-center gap-1 border-b pb-3 mb-5 ${
            isDark ? "border-zinc-800" : "border-zinc-200"
          }`}
        >
          {allowEmail && (
            <button
              type="button"
              onClick={() => {
                setTab("email");
                setError(null);
                setResultMsg(null);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                tab === "email"
                  ? isDark
                    ? "bg-zinc-800 text-white"
                    : "bg-zinc-900 text-white"
                  : subtleText
              }`}
            >
              <Mail className="h-3.5 w-3.5" />
              Email
            </button>
          )}
          {allowRss && (
            <button
              type="button"
              onClick={() => {
                setTab("rss");
                setError(null);
                setResultMsg(null);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                tab === "rss"
                  ? isDark
                    ? "bg-zinc-800 text-white"
                    : "bg-zinc-900 text-white"
                  : subtleText
              }`}
            >
              <Rss className="h-3.5 w-3.5" />
              RSS
            </button>
          )}
          {allowWebhook && (
            <button
              type="button"
              onClick={() => {
                setTab("webhook");
                setError(null);
                setResultMsg(null);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                tab === "webhook"
                  ? isDark
                    ? "bg-zinc-800 text-white"
                    : "bg-zinc-900 text-white"
                  : subtleText
              }`}
            >
              <Webhook className="h-3.5 w-3.5" />
              Webhook
            </button>
          )}
        </div>

        {tab === "rss" ? (
          <div className="space-y-4">
            <p className={`text-xs leading-relaxed ${subtleText}`}>
              Subscribe to {pageName} incident and maintenance updates in any
              RSS reader or Slack RSS integration.
            </p>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={rssUrl}
                className={`flex-1 rounded-lg border px-3 py-2 text-xs font-mono ${inputBg}`}
              />
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(rssUrl);
                  setCopiedRss(true);
                  setTimeout(() => setCopiedRss(false), 2000);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 cursor-pointer"
              >
                {copiedRss ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                Copy
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-400">
                {error}
              </div>
            )}
            {resultMsg && (
              <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-400">
                {resultMsg}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium mb-1.5">
                {tab === "email"
                  ? "Enter your email address"
                  : "Enter your webhook endpoint URL"}
              </label>
              <input
                type={tab === "email" ? "email" : "url"}
                required
                value={endpoint}
                onChange={(e) => setEndpoint(e.target.value)}
                placeholder={
                  tab === "email"
                    ? "e.g. hello@example.com"
                    : "https://hooks.example.com/status"
                }
                className={`w-full rounded-lg border px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none ${inputBg}`}
              />
            </div>

            {components.length > 0 && (
              <div className="space-y-2">
                <label className="block text-xs font-medium">
                  Which updates do you want?
                </label>

                <button
                  type="button"
                  onClick={() => setScope("all")}
                  className={`flex w-full items-center gap-2.5 rounded-lg border px-3 py-2.5 text-left text-xs font-medium transition cursor-pointer ${
                    scope === "all"
                      ? isDark
                        ? "border-zinc-400 bg-zinc-900"
                        : "border-zinc-900 bg-zinc-50"
                      : isDark
                      ? "border-zinc-800"
                      : "border-zinc-200"
                  }`}
                >
                  <span
                    className={`h-3.5 w-3.5 rounded-full border flex items-center justify-center ${
                      scope === "all" ? "border-emerald-500" : "border-zinc-500"
                    }`}
                  >
                    {scope === "all" && (
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                    )}
                  </span>
                  All components
                </button>

                <div
                  className={`rounded-lg border transition ${
                    scope === "specific"
                      ? isDark
                        ? "border-zinc-400 bg-zinc-900/60"
                        : "border-zinc-900 bg-zinc-50"
                      : isDark
                      ? "border-zinc-800"
                      : "border-zinc-200"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setScope("specific")}
                    className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left text-xs font-medium cursor-pointer"
                  >
                    <span
                      className={`h-3.5 w-3.5 rounded-full border flex items-center justify-center ${
                        scope === "specific"
                          ? "border-emerald-500"
                          : "border-zinc-500"
                      }`}
                    >
                      {scope === "specific" && (
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                      )}
                    </span>
                    Specific components
                  </button>

                  {scope === "specific" && (
                    <div
                      className={`border-t px-3 py-2.5 space-y-2 ${
                        isDark ? "border-zinc-800" : "border-zinc-200"
                      }`}
                    >
                      <div className="flex items-center justify-between text-[11px]">
                        <span className={subtleText}>
                          {selectedIds.length} of {components.length} selected
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedIds(components.map((c) => c.id))
                            }
                            className="underline hover:text-emerald-400 cursor-pointer"
                          >
                            Select all
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedIds([])}
                            className="underline hover:text-emerald-400 cursor-pointer"
                          >
                            Clear
                          </button>
                        </div>
                      </div>
                      <div className="max-h-36 overflow-y-auto space-y-1.5">
                        {components.map((c) => (
                          <label
                            key={c.id}
                            className="flex items-center gap-2 text-xs cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={selectedIds.includes(c.id)}
                              onChange={() => toggleComp(c.id)}
                              className="rounded"
                            />
                            {c.name}
                          </label>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            <p className={`text-[11px] leading-relaxed ${subtleText}`}>
              {tab === "email"
                ? "You'll receive emails for new incidents, as well as updates to existing incidents."
                : "We will send JSON HTTP POST notifications for incident and maintenance updates."}
            </p>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white text-zinc-950 hover:bg-zinc-200 disabled:opacity-50 px-4 py-2 text-xs font-semibold transition cursor-pointer"
              >
                {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Subscribe
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
