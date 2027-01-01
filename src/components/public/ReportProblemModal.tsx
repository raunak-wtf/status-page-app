"use client";

import { useState } from "react";
import { X, Loader2 } from "lucide-react";

export function ReportProblemModal({
  pageSlug,
  components,
  isDark,
  onClose,
}: {
  pageSlug: string;
  components: { id: string; name: string }[];
  isDark: boolean;
  onClose: () => void;
}) {
  const [reporterEmail, setReporterEmail] = useState("");
  const [componentId, setComponentId] = useState("");
  const [summary, setSummary] = useState("");
  const [details, setDetails] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/public/${pageSlug}/report`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reporterEmail,
          componentId: componentId || null,
          summary,
          details,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to submit report");
        return;
      }
      setSubmitted(true);
    } catch {
      setError("Network error while sending report");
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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div
        className={`w-full max-w-md rounded-2xl border p-6 shadow-2xl ${cardBg}`}
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-semibold">Report a problem</h2>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-zinc-400 hover:text-zinc-200 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {submitted ? (
          <div className="space-y-4">
            <p className="text-sm text-emerald-400">
              Thank you — your problem report has been sent to our team.
            </p>
            <div className="flex justify-end">
              <button
                onClick={onClose}
                className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950 cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3.5">
            {error && (
              <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-400">
                {error}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium mb-1">
                Your email (optional)
              </label>
              <input
                type="email"
                value={reporterEmail}
                onChange={(e) => setReporterEmail(e.target.value)}
                placeholder="you@example.com"
                className={`w-full rounded-lg border px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none ${inputBg}`}
              />
            </div>

            {components.length > 0 && (
              <div>
                <label className="block text-xs font-medium mb-1">
                  Affected component
                </label>
                <select
                  value={componentId}
                  onChange={(e) => setComponentId(e.target.value)}
                  className={`w-full rounded-lg border px-3 py-2 text-sm ${inputBg}`}
                >
                  <option value="">Not sure / General</option>
                  {components.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium mb-1">
                What&apos;s happening?
              </label>
              <input
                type="text"
                required
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="e.g. Seeing 502 errors on API requests"
                className={`w-full rounded-lg border px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none ${inputBg}`}
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Details</label>
              <textarea
                rows={3}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                placeholder="Any extra context, region, or timestamps..."
                className={`w-full rounded-lg border px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none ${inputBg}`}
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-zinc-700 px-3.5 py-2 text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
              >
                {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Submit report
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
