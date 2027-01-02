"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  Code2,
  Copy,
  Globe,
  Loader2,
  Play,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";
import type { IncidentTemplate } from "@/db/schema";
import type { ConfirmDialogOptions } from "@/components/ui/ConfirmDialog";
import type { OptimisticRunner } from "./PageAdminClient";
import type { PageDetailPayload } from "./types";
import { ComponentsSettingsSection } from "./ComponentsSettingsSection";
import { IntegrationsSettingsSection } from "./IntegrationsSettingsSection";

type SettingsSection =
  | "basic"
  | "branding"
  | "components"
  | "custom_domain"
  | "customization"
  | "integrations"
  | "monitors"
  | "page_views"
  | "subscriptions"
  | "templates"
  | "widget_api";

const NAV_ITEMS: { id: SettingsSection; label: string }[] = [
  { id: "basic", label: "Basic settings" },
  { id: "branding", label: "Branding and theming" },
  { id: "components", label: "Components" },
  { id: "custom_domain", label: "Custom domain" },
  { id: "customization", label: "Customization" },
  { id: "integrations", label: "Integrations" },
  { id: "monitors", label: "Uptime monitors" },
  { id: "page_views", label: "Page views" },
  { id: "subscriptions", label: "Subscriptions" },
  { id: "templates", label: "Templates and drafting" },
  { id: "widget_api", label: "Widget API" },
];

export function SettingsTab({
  data,
  appUrl,
  onRefresh,
  onUseTemplate,
  onConfirm,
  onNotify,
  onOptimistic,
  onMutateLocal,
}: {
  data: PageDetailPayload;
  appUrl: string;
  onRefresh: () => Promise<void>;
  onUseTemplate: (tpl: IncidentTemplate) => void;
  onConfirm: (opts: ConfirmDialogOptions) => void;
  onNotify: (msg: string, type?: "success" | "error") => void;
  onOptimistic: OptimisticRunner;
  onMutateLocal: React.Dispatch<React.SetStateAction<PageDetailPayload>>;
}) {
  const router = useRouter();
  const [section, setSection] = useState<SettingsSection>("components");
  const [saving, setSaving] = useState(false);

  // Basic settings state
  const [name, setName] = useState(data.page.name);
  const [slug, setSlug] = useState(data.page.slug);
  const [description, setDescription] = useState(data.page.description);
  const [isDefault, setIsDefault] = useState(data.page.isDefault);
  const [isPublished, setIsPublished] = useState(data.page.isPublished);
  const [supportUrl, setSupportUrl] = useState(data.page.supportUrl);
  const [supportEmail, setSupportEmail] = useState(data.page.supportEmail);
  const [privacyPolicyUrl, setPrivacyPolicyUrl] = useState(
    data.page.privacyPolicyUrl
  );
  const [termsOfServiceUrl, setTermsOfServiceUrl] = useState(
    data.page.termsOfServiceUrl
  );

  // Branding state
  const [logoUrl, setLogoUrl] = useState(data.page.logoUrl);
  const [faviconUrl, setFaviconUrl] = useState(data.page.faviconUrl);
  const [theme, setTheme] = useState(data.page.theme);
  const [brandColor, setBrandColor] = useState(data.page.brandColor);
  const [hidePoweredBy, setHidePoweredBy] = useState(data.page.hidePoweredBy);
  const [uploadingField, setUploadingField] = useState<string | null>(null);

  // Customization state
  const [operationalTitle, setOperationalTitle] = useState(
    data.page.operationalTitle
  );
  const [operationalSubtitle, setOperationalSubtitle] = useState(
    data.page.operationalSubtitle
  );
  const [customFooterText, setCustomFooterText] = useState(
    data.page.customFooterText
  );
  const [showReportProblem, setShowReportProblem] = useState(
    data.page.showReportProblem
  );
  const [showSubscribeButton, setShowSubscribeButton] = useState(
    data.page.showSubscribeButton
  );
  const [allowEmailSubscriptions, setAllowEmailSubscriptions] = useState(
    data.page.allowEmailSubscriptions
  );
  const [allowRssSubscriptions, setAllowRssSubscriptions] = useState(
    data.page.allowRssSubscriptions
  );
  const [allowWebhookSubscriptions, setAllowWebhookSubscriptions] = useState(
    data.page.allowWebhookSubscriptions
  );

  // Subscribers form
  const [subChannel, setSubChannel] = useState<"email" | "webhook">("email");
  const [subEndpoint, setSubEndpoint] = useState("");

  // Template form
  const [tplName, setTplName] = useState("");
  const [tplType, setTplType] = useState<"incident" | "maintenance" | "notice">(
    "incident"
  );
  const [tplTitle, setTplTitle] = useState("");
  const [tplMessage, setTplMessage] = useState("");

  // Custom domain state
  const [customDomain, setCustomDomain] = useState(
    data.page.customDomain || ""
  );

  // Monitors form state
  const [monName, setMonName] = useState("");
  const [monUrl, setMonUrl] = useState("");
  const [monCompId, setMonCompId] = useState("");
  const [monExpected, setMonExpected] = useState(200);
  const [monAutoComp, setMonAutoComp] = useState(true);
  const [monAutoInc, setMonAutoInc] = useState(false);
  const [runningMonitorId, setRunningMonitorId] = useState<string | null>(null);

  const [copiedWidget, setCopiedWidget] = useState(false);

  async function savePagePatch(patch: Record<string, unknown>) {
    await onOptimistic(
      (prev) => ({
        ...prev,
        page: { ...prev.page, ...patch },
      }),
      () =>
        fetch(`/api/admin/pages/${data.page.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        }),
      {
        successMessage: "Saved changes",
        errorMessage: "Failed to save settings",
      }
    );
  }

  async function handleFileUpload(
    file: File,
    folder: "logos" | "favicons",
    onDone: (url: string) => void
  ) {
    setUploadingField(folder);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("folder", folder);
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const body = await res.json();
      if (!res.ok) {
        onNotify(body.error || "Upload failed", "error");
        return;
      }
      onDone(body.url);
      onNotify("Uploaded to Cloudflare R2");
    } finally {
      setUploadingField(null);
    }
  }

  function handleDeletePage() {
    onConfirm({
      title: `Delete "${data.page.name}"?`,
      description:
        "This permanently deletes the status page along with all components, incidents, monitors, and subscribers. This action cannot be undone.",
      confirmLabel: "Delete status page",
      variant: "danger",
      onConfirm: async () => {
        const res = await fetch(`/api/admin/pages/${data.page.id}`, {
          method: "DELETE",
        });
        if (!res.ok) {
          onNotify("Failed to delete status page", "error");
          return;
        }
        router.push("/admin");
        router.refresh();
      },
    });
  }

  async function addSubscriber(e: React.FormEvent) {
    e.preventDefault();
    if (!subEndpoint.trim()) return;
    await fetch(`/api/admin/pages/${data.page.id}/subscribers`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        channel: subChannel,
        endpoint: subEndpoint.trim(),
        allComponents: true,
      }),
    });
    setSubEndpoint("");
    await onRefresh();
    onNotify("Subscriber added");
  }

  function removeSubscriber(id: string) {
    void onOptimistic(
      (prev) => ({
        ...prev,
        subscribers: prev.subscribers.filter((s) => s.id !== id),
      }),
      () =>
        fetch(`/api/admin/pages/${data.page.id}/subscribers?id=${id}`, {
          method: "DELETE",
        }),
      {
        successMessage: "Subscriber removed",
        errorMessage: "Failed to remove subscriber",
      }
    );
  }

  async function createTemplate(e: React.FormEvent) {
    e.preventDefault();
    if (!tplName.trim() || !tplTitle.trim() || !tplMessage.trim()) return;
    await fetch(`/api/admin/pages/${data.page.id}/templates`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: tplName.trim(),
        type: tplType,
        title: tplTitle.trim(),
        status: tplType === "maintenance" ? "scheduled" : "investigating",
        impact: tplType === "maintenance" ? "maintenance" : "minor",
        message: tplMessage.trim(),
        componentIds: [],
      }),
    });
    setTplName("");
    setTplTitle("");
    setTplMessage("");
    await onRefresh();
    onNotify("Template created");
  }

  function deleteTemplate(id: string) {
    void onOptimistic(
      (prev) => ({
        ...prev,
        templates: prev.templates.filter((t) => t.id !== id),
      }),
      () =>
        fetch(`/api/admin/pages/${data.page.id}/templates?id=${id}`, {
          method: "DELETE",
        }),
      {
        successMessage: "Template deleted",
        errorMessage: "Failed to delete template",
      }
    );
  }

  async function createMonitor(e: React.FormEvent) {
    e.preventDefault();
    if (!monName.trim() || !monUrl.trim()) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/pages/${data.page.id}/monitors`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: monName.trim(),
          url: monUrl.trim(),
          componentId: monCompId || null,
          expectedStatus: Number(monExpected) || 200,
          autoUpdateComponent: monAutoComp,
          autoCreateIncident: monAutoInc,
        }),
      });
      if (!res.ok) {
        const d = await res.json();
        onNotify(d.error || "Failed to add monitor", "error");
        return;
      }
      setMonName("");
      setMonUrl("");
      setMonCompId("");
      await onRefresh();
      onNotify("Monitor created & checked");
    } finally {
      setSaving(false);
    }
  }

  async function runMonitorNow(id: string) {
    setRunningMonitorId(id);
    try {
      await fetch(`/api/admin/pages/${data.page.id}/monitors`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action: "run" }),
      });
      await onRefresh();
      onNotify("Monitor check completed");
    } finally {
      setRunningMonitorId(null);
    }
  }

  function deleteMonitor(id: string) {
    void onOptimistic(
      (prev) => ({
        ...prev,
        monitors: prev.monitors.filter((m) => m.id !== id),
      }),
      () =>
        fetch(`/api/admin/pages/${data.page.id}/monitors?id=${id}`, {
          method: "DELETE",
        }),
      {
        successMessage: "Monitor removed",
        errorMessage: "Failed to remove monitor",
      }
    );
  }

  const widgetEndpoint = `${appUrl}/api/public/${data.page.slug}/widget`;
  const widgetSnippet = `<script>
fetch("${widgetEndpoint}")
  .then(r => r.json())
  .then(data => {
    console.log(data.page.name, data.status.title);
  });
</script>`;

  const totalViews = data.pageViews.reduce((acc, v) => acc + v.views, 0);
  const maxDayViews = Math.max(1, ...data.pageViews.map((v) => v.views));

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-8 py-6 md:flex-row">
      {/* Left Sidebar (exact incident.io settings nav) */}
      <aside className="w-full shrink-0 md:w-56">
        <nav className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`w-full rounded-lg px-3.5 py-2 text-left text-sm transition cursor-pointer ${
                  active
                    ? "border border-[#1CD86A] bg-[#0a0a0a] font-medium text-white shadow-2xs"
                    : "text-zinc-400 hover:bg-[#141414] hover:text-white"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Main Settings Content */}
      <div className="min-w-0 flex-1">
        {section === "components" && (
          <ComponentsSettingsSection
            data={data}
            onSavePagePatch={savePagePatch}
            onConfirm={onConfirm}
            onNotify={onNotify}
            onOptimistic={onOptimistic}
            onMutateLocal={onMutateLocal}
            onImportedPage={(patch) => {
              // The forms below keep their own copy, which a later save would write back.
              if (patch.logoUrl) setLogoUrl(patch.logoUrl);
              if (patch.faviconUrl) setFaviconUrl(patch.faviconUrl);
              if (patch.termsOfServiceUrl) setTermsOfServiceUrl(patch.termsOfServiceUrl);
              if (patch.privacyPolicyUrl) setPrivacyPolicyUrl(patch.privacyPolicyUrl);
            }}
          />
        )}

        {section === "integrations" && (
          <IntegrationsSettingsSection
            pageId={data.page.id}
            onConfirm={onConfirm}
            onNotify={onNotify}
          />
        )}

        {section === "custom_domain" && (
          <div className="space-y-6">
            <div>
              <h2 className="text-lg font-semibold text-white">
                Custom domain
              </h2>
              <p className="mt-1 text-sm text-zinc-500">
                Serve this status page on your own subdomain (e.g.{" "}
                <code>status.yourdomain.com</code>) via Cloudflare Custom Domains.
              </p>
            </div>

            <div className="rounded-xl border border-[#1f1f1f] bg-[#0a0a0a] p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">
                  Hostname
                </label>
                <div className="flex items-center gap-2">
                  <Globe className="h-4 w-4 text-zinc-400" />
                  <input
                    type="text"
                    value={customDomain}
                    onChange={(e) => setCustomDomain(e.target.value)}
                    placeholder="status.yourdomain.com"
                    className="flex-1 rounded-lg border border-[#262626] px-3 py-2 text-sm"
                  />
                </div>
                <p className="mt-1.5 text-xs text-zinc-500">
                  Add this hostname under Cloudflare Workers &amp; Pages &rarr;
                  Settings &rarr; Domains &amp; Routes, then save it here.
                  Incoming requests to that host automatically route to this
                  status page.
                </p>
              </div>
              <div className="flex justify-end">
                <button
                  disabled={saving}
                  onClick={() =>
                    savePagePatch({ customDomain: customDomain.trim() || null })
                  }
                  className="rounded-lg bg-[#1CD86A] text-black hover:bg-[#19c460] px-4 py-2 text-xs font-medium text-black hover:bg-[#19c460] cursor-pointer"
                >
                  Save custom domain
                </button>
              </div>
            </div>
          </div>
        )}

        {section === "monitors" && (
          <div className="space-y-6">
            <div>
              <h2 className="text-lg font-semibold text-white">
                Uptime monitors ({data.monitors.length})
              </h2>
              <p className="mt-1 text-sm text-zinc-500">
                Automatically ping HTTP/HTTPS endpoints, update component status,
                and optionally open incidents on consecutive failures.
              </p>
            </div>

            <form
              onSubmit={createMonitor}
              className="rounded-xl border border-[#1f1f1f] bg-[#0a0a0a] p-5 space-y-3"
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  type="text"
                  required
                  value={monName}
                  onChange={(e) => setMonName(e.target.value)}
                  placeholder="Monitor name (e.g. Public API Health)"
                  className="rounded-lg border border-[#262626] px-3 py-2 text-xs"
                />
                <input
                  type="url"
                  required
                  value={monUrl}
                  onChange={(e) => setMonUrl(e.target.value)}
                  placeholder="https://api.example.com/health"
                  className="rounded-lg border border-[#262626] px-3 py-2 text-xs"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <select
                  value={monCompId}
                  onChange={(e) => setMonCompId(e.target.value)}
                  className="rounded-lg border border-[#262626] bg-[#0a0a0a] px-3 py-2 text-xs"
                >
                  <option value="">Link to component (optional)</option>
                  {data.components.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={100}
                  max={599}
                  value={monExpected}
                  onChange={(e) => setMonExpected(Number(e.target.value))}
                  placeholder="Expected HTTP status (200)"
                  className="rounded-lg border border-[#262626] px-3 py-2 text-xs"
                />
              </div>
              <div className="flex flex-wrap gap-5 pt-1">
                <label className="flex items-center gap-2 text-xs text-zinc-300">
                  <input
                    type="checkbox"
                    checked={monAutoComp}
                    onChange={(e) => setMonAutoComp(e.target.checked)}
                  />
                  Auto-update linked component status
                </label>
                <label className="flex items-center gap-2 text-xs text-zinc-300">
                  <input
                    type="checkbox"
                    checked={monAutoInc}
                    onChange={(e) => setMonAutoInc(e.target.checked)}
                  />
                  Auto-create incident after 2 consecutive failures
                </label>
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#1CD86A] text-black hover:bg-[#19c460] px-3.5 py-2 text-xs font-medium text-black hover:bg-[#19c460] cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add &amp; test monitor
                </button>
              </div>
            </form>

            <div className="divide-y divide-[#1a1a1a] rounded-xl border border-[#1f1f1f] bg-[#0a0a0a]">
              {data.monitors.length === 0 ? (
                <div className="p-6 text-center text-xs text-zinc-500">
                  No uptime monitors configured yet.
                </div>
              ) : (
                data.monitors.map((mon) => (
                  <div
                    key={mon.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-2.5 w-2.5 rounded-full ${
                            mon.lastStatus === "up"
                              ? "bg-[#1CD86A]/100"
                              : mon.lastStatus === "down"
                              ? "bg-red-500/100"
                              : mon.lastStatus === "degraded"
                              ? "bg-amber-500"
                              : "bg-zinc-300"
                          }`}
                        />
                        <span className="text-sm font-medium text-white">
                          {mon.name}
                        </span>
                        {mon.lastLatencyMs != null && (
                          <span className="rounded bg-[#141414] px-1.5 py-0.5 text-[10px] font-mono text-zinc-400">
                            {mon.lastLatencyMs} ms
                          </span>
                        )}
                        {mon.lastStatusCode != null && (
                          <span className="rounded bg-[#141414] px-1.5 py-0.5 text-[10px] font-mono text-zinc-400">
                            HTTP {mon.lastStatusCode}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-xs text-zinc-500">
                        {mon.url}
                        {mon.lastError ? ` · ${mon.lastError}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={runningMonitorId === mon.id}
                        onClick={() => runMonitorNow(mon.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#1f1f1f] px-2.5 py-1.5 text-xs font-medium text-zinc-300 hover:bg-[#121212] cursor-pointer"
                      >
                        {runningMonitorId === mon.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Play className="h-3 w-3" />
                        )}
                        Run now
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteMonitor(mon.id)}
                        className="rounded p-1.5 text-zinc-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="rounded-xl border border-[#1f1f1f] bg-[#121212] p-4 space-y-2">
              <h3 className="text-xs font-semibold text-zinc-200">
                Automated Cron Endpoint
              </h3>
              <p className="text-xs text-zinc-400">
                Trigger all active monitors every 1–5 minutes using a Cloudflare
                Cron Trigger or external cron service:
              </p>
              <pre className="rounded-lg bg-zinc-950 p-3 text-[11px] text-emerald-300 overflow-x-auto">
{`curl -X POST "${appUrl}/api/cron/monitors" \\
  -H "Authorization: Bearer $CRON_SECRET"`}
              </pre>
            </div>
          </div>
        )}

        {section === "basic" && (
          <div className="space-y-6">
            <div>
              <h2 className="text-lg font-semibold text-white">
                Basic settings
              </h2>
              <p className="mt-1 text-sm text-zinc-500">
                Configure your status page identity, URL slug, and contact links.
              </p>
            </div>

            <div className="rounded-xl border border-[#1f1f1f] bg-[#0a0a0a] p-6 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1">
                    Page Name
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-lg border border-[#262626] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1">
                    URL Slug
                  </label>
                  <div className="flex items-center rounded-lg border border-[#262626]">
                    <span className="pl-3 text-xs text-zinc-400">/s/</span>
                    <input
                      type="text"
                      value={slug}
                      onChange={(e) => setSlug(e.target.value)}
                      className="w-full rounded-r-lg px-1.5 py-2 text-sm focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-lg border border-[#262626] px-3 py-2 text-sm"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1">
                    Support Email (receives problem reports)
                  </label>
                  <input
                    type="email"
                    value={supportEmail}
                    onChange={(e) => setSupportEmail(e.target.value)}
                    placeholder="support@company.com"
                    className="w-full rounded-lg border border-[#262626] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1">
                    Support URL (optional external link)
                  </label>
                  <input
                    type="url"
                    value={supportUrl}
                    onChange={(e) => setSupportUrl(e.target.value)}
                    placeholder="https://support.company.com"
                    className="w-full rounded-lg border border-[#262626] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1">
                    Privacy Policy URL
                  </label>
                  <input
                    type="url"
                    value={privacyPolicyUrl}
                    onChange={(e) => setPrivacyPolicyUrl(e.target.value)}
                    placeholder="https://company.com/privacy"
                    className="w-full rounded-lg border border-[#262626] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1">
                    Terms of Service URL
                  </label>
                  <input
                    type="url"
                    value={termsOfServiceUrl}
                    onChange={(e) => setTermsOfServiceUrl(e.target.value)}
                    placeholder="https://company.com/terms"
                    className="w-full rounded-lg border border-[#262626] px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-6 pt-2">
                <label className="flex items-center gap-2 text-xs font-medium text-zinc-300">
                  <input
                    type="checkbox"
                    checked={isPublished}
                    onChange={(e) => setIsPublished(e.target.checked)}
                  />
                  Publicly accessible
                </label>
                <label className="flex items-center gap-2 text-xs font-medium text-zinc-300">
                  <input
                    type="checkbox"
                    checked={isDefault}
                    onChange={(e) => setIsDefault(e.target.checked)}
                  />
                  Default status page at root (/)
                </label>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  disabled={saving}
                  onClick={() =>
                    savePagePatch({
                      name,
                      slug,
                      description,
                      isDefault,
                      isPublished,
                      supportEmail,
                      supportUrl,
                      privacyPolicyUrl,
                      termsOfServiceUrl,
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#1CD86A] text-black hover:bg-[#19c460] px-4 py-2 text-xs font-medium text-black hover:bg-[#19c460] cursor-pointer"
                >
                  {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Save basic settings
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-red-500/30 bg-red-500/100/10 p-5 flex items-center justify-between gap-4">
              <div>
                <h3 className="text-sm font-semibold text-red-300">
                  Delete status page
                </h3>
                <p className="text-xs text-red-400">
                  Permanently removes this page, its components, incidents, and
                  subscribers.
                </p>
              </div>
              <button
                onClick={handleDeletePage}
                className="rounded-lg bg-red-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-red-500/100 cursor-pointer"
              >
                Delete page
              </button>
            </div>
          </div>
        )}

        {section === "branding" && (
          <div className="space-y-6">
            <div>
              <h2 className="text-lg font-semibold text-white">
                Branding and theming
              </h2>
              <p className="mt-1 text-sm text-zinc-500">
                Upload your logo and favicon to Cloudflare R2 / S3 and customize
                the visual theme.
              </p>
            </div>

            <div className="rounded-xl border border-[#1f1f1f] bg-[#0a0a0a] p-6 space-y-5">
              {/* Logo upload */}
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Logo Image
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    type="url"
                    value={logoUrl}
                    onChange={(e) => setLogoUrl(e.target.value)}
                    placeholder="https://... or upload to R2/S3"
                    className="flex-1 min-w-[220px] rounded-lg border border-[#262626] px-3 py-2 text-sm"
                  />
                  <label className="inline-flex items-center gap-1.5 rounded-lg border border-[#262626] bg-[#121212] px-3.5 py-2 text-xs font-medium text-zinc-300 hover:bg-[#141414] cursor-pointer">
                    {uploadingField === "logos" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Upload className="h-3.5 w-3.5" />
                    )}
                    Upload to R2
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleFileUpload(f, "logos", setLogoUrl);
                      }}
                    />
                  </label>
                </div>
                {logoUrl && (
                  <div className="mt-2 inline-flex items-center gap-2 rounded-lg bg-zinc-900 p-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={logoUrl}
                      alt="Logo preview"
                      className="h-7 max-w-[160px] object-contain"
                    />
                  </div>
                )}
              </div>

              {/* Favicon upload */}
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Favicon
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    type="url"
                    value={faviconUrl}
                    onChange={(e) => setFaviconUrl(e.target.value)}
                    placeholder="https://... or upload to R2/S3"
                    className="flex-1 min-w-[220px] rounded-lg border border-[#262626] px-3 py-2 text-sm"
                  />
                  <label className="inline-flex items-center gap-1.5 rounded-lg border border-[#262626] bg-[#121212] px-3.5 py-2 text-xs font-medium text-zinc-300 hover:bg-[#141414] cursor-pointer">
                    {uploadingField === "favicons" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Upload className="h-3.5 w-3.5" />
                    )}
                    Upload to R2
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleFileUpload(f, "favicons", setFaviconUrl);
                      }}
                    />
                  </label>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Public Page Theme
                  </label>
                  <select
                    value={theme}
                    onChange={(e) => setTheme(e.target.value)}
                    className="w-full rounded-lg border border-[#262626] bg-[#0a0a0a] px-3 py-2 text-sm"
                  >
                    <option value="dark">Dark (incident.io dark)</option>
                    <option value="light">Light</option>
                    <option value="system">System default</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Brand Accent Color
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={brandColor}
                      onChange={(e) => setBrandColor(e.target.value)}
                      className="h-9 w-12 rounded border border-[#262626] p-0.5 cursor-pointer"
                    />
                    <input
                      type="text"
                      value={brandColor}
                      onChange={(e) => setBrandColor(e.target.value)}
                      className="flex-1 rounded-lg border border-[#262626] px-3 py-2 text-sm font-mono"
                    />
                  </div>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-medium text-zinc-300">
                <input
                  type="checkbox"
                  checked={hidePoweredBy}
                  onChange={(e) => setHidePoweredBy(e.target.checked)}
                />
                Hide footer attribution
              </label>

              <div className="flex justify-end">
                <button
                  disabled={saving}
                  onClick={() =>
                    savePagePatch({
                      logoUrl,
                      faviconUrl,
                      theme,
                      brandColor,
                      hidePoweredBy,
                    })
                  }
                  className="rounded-lg bg-[#1CD86A] text-black hover:bg-[#19c460] px-4 py-2 text-xs font-medium text-black hover:bg-[#19c460] cursor-pointer"
                >
                  Save branding
                </button>
              </div>
            </div>
          </div>
        )}

        {section === "customization" && (
          <div className="space-y-6">
            <div>
              <h2 className="text-lg font-semibold text-white">
                Customization
              </h2>
              <p className="mt-1 text-sm text-zinc-500">
                Customize copy, subscription channels, and public visitor controls.
              </p>
            </div>

            <div className="rounded-xl border border-[#1f1f1f] bg-[#0a0a0a] p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">
                  Operational Banner Title
                </label>
                <input
                  type="text"
                  value={operationalTitle}
                  onChange={(e) => setOperationalTitle(e.target.value)}
                  className="w-full rounded-lg border border-[#262626] px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">
                  Operational Banner Subtitle
                </label>
                <input
                  type="text"
                  value={operationalSubtitle}
                  onChange={(e) => setOperationalSubtitle(e.target.value)}
                  className="w-full rounded-lg border border-[#262626] px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">
                  Custom Footer Text
                </label>
                <input
                  type="text"
                  value={customFooterText}
                  onChange={(e) => setCustomFooterText(e.target.value)}
                  placeholder="© 2027 Your Company"
                  className="w-full rounded-lg border border-[#262626] px-3 py-2 text-sm"
                />
              </div>

              <div className="grid gap-2.5 pt-2 sm:grid-cols-2">
                <label className="flex items-center gap-2 text-xs text-zinc-300">
                  <input
                    type="checkbox"
                    checked={showReportProblem}
                    onChange={(e) => setShowReportProblem(e.target.checked)}
                  />
                  Show &ldquo;Report a problem&rdquo; button
                </label>
                <label className="flex items-center gap-2 text-xs text-zinc-300">
                  <input
                    type="checkbox"
                    checked={showSubscribeButton}
                    onChange={(e) => setShowSubscribeButton(e.target.checked)}
                  />
                  Show &ldquo;Subscribe to updates&rdquo; button
                </label>
                <label className="flex items-center gap-2 text-xs text-zinc-300">
                  <input
                    type="checkbox"
                    checked={allowEmailSubscriptions}
                    onChange={(e) =>
                      setAllowEmailSubscriptions(e.target.checked)
                    }
                  />
                  Allow Email subscriptions (Resend)
                </label>
                <label className="flex items-center gap-2 text-xs text-zinc-300">
                  <input
                    type="checkbox"
                    checked={allowRssSubscriptions}
                    onChange={(e) => setAllowRssSubscriptions(e.target.checked)}
                  />
                  Enable RSS feed (/rss.xml)
                </label>
                <label className="flex items-center gap-2 text-xs text-zinc-300">
                  <input
                    type="checkbox"
                    checked={allowWebhookSubscriptions}
                    onChange={(e) =>
                      setAllowWebhookSubscriptions(e.target.checked)
                    }
                  />
                  Allow Webhook / Slack subscriptions
                </label>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  disabled={saving}
                  onClick={() =>
                    savePagePatch({
                      operationalTitle,
                      operationalSubtitle,
                      customFooterText,
                      showReportProblem,
                      showSubscribeButton,
                      allowEmailSubscriptions,
                      allowRssSubscriptions,
                      allowWebhookSubscriptions,
                    })
                  }
                  className="rounded-lg bg-[#1CD86A] text-black hover:bg-[#19c460] px-4 py-2 text-xs font-medium text-black hover:bg-[#19c460] cursor-pointer"
                >
                  Save customization
                </button>
              </div>
            </div>
          </div>
        )}

        {section === "page_views" && (
          <div className="space-y-6">
            <div>
              <h2 className="text-lg font-semibold text-white">
                Page views
              </h2>
              <p className="mt-1 text-sm text-zinc-500">
                Daily visitor traffic for your public status page over the last
                30 days.
              </p>
            </div>

            <div className="rounded-xl border border-[#1f1f1f] bg-[#0a0a0a] p-6">
              <div className="mb-6">
                <span className="text-xs font-medium text-zinc-500">
                  30-Day Total Views
                </span>
                <p className="text-3xl font-bold text-white">
                  {totalViews.toLocaleString()}
                </p>
              </div>

              {data.pageViews.length === 0 ? (
                <p className="text-xs text-zinc-500">
                  No visits recorded yet. Open your public status page to see
                  traffic appear here.
                </p>
              ) : (
                <div className="flex h-44 items-end gap-1.5">
                  {[...data.pageViews].reverse().map((pv) => (
                    <div
                      key={pv.id}
                      className="group relative flex flex-1 flex-col items-center justify-end h-full"
                    >
                      <div
                        style={{
                          height: `${Math.max(8, (pv.views / maxDayViews) * 100)}%`,
                        }}
                        className="w-full rounded-t bg-[#1CD86A]/100/80 group-hover:bg-emerald-600 transition"
                        title={`${pv.day}: ${pv.views} views`}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {section === "subscriptions" && (
          <div className="space-y-6">
            <div>
              <h2 className="text-lg font-semibold text-white">
                Subscriptions ({data.subscribers.length})
              </h2>
              <p className="mt-1 text-sm text-zinc-500">
                Manage email and webhook subscribers who receive incident and
                maintenance notifications.
              </p>
            </div>

            <form
              onSubmit={addSubscriber}
              className="flex flex-wrap items-center gap-2 rounded-xl border border-[#1f1f1f] bg-[#0a0a0a] p-4"
            >
              <select
                value={subChannel}
                onChange={(e) =>
                  setSubChannel(e.target.value as "email" | "webhook")
                }
                className="rounded-lg border border-[#262626] bg-[#0a0a0a] px-3 py-2 text-xs"
              >
                <option value="email">Email</option>
                <option value="webhook">Webhook URL</option>
              </select>
              <input
                type={subChannel === "email" ? "email" : "url"}
                required
                value={subEndpoint}
                onChange={(e) => setSubEndpoint(e.target.value)}
                placeholder={
                  subChannel === "email"
                    ? "customer@company.com"
                    : "https://hooks.slack.com/services/..."
                }
                className="flex-1 min-w-[220px] rounded-lg border border-[#262626] px-3 py-2 text-xs"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-lg bg-[#1CD86A] text-black hover:bg-[#19c460] px-3.5 py-2 text-xs font-medium text-black hover:bg-[#19c460] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Add subscriber
              </button>
            </form>

            <div className="divide-y divide-[#1a1a1a] rounded-xl border border-[#1f1f1f] bg-[#0a0a0a]">
              {data.subscribers.length === 0 ? (
                <div className="p-6 text-center text-xs text-zinc-500">
                  No subscribers yet.
                </div>
              ) : (
                data.subscribers.map((sub) => (
                  <div
                    key={sub.id}
                    className="flex items-center justify-between gap-3 px-4 py-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium text-white">
                          {sub.endpoint}
                        </span>
                        <span className="rounded bg-[#141414] px-1.5 py-0.5 text-[10px] font-medium uppercase text-zinc-400">
                          {sub.channel}
                        </span>
                        {sub.verified ? (
                          <span className="rounded bg-[#1CD86A]/10 px-1.5 py-0.5 text-[10px] font-medium text-[#1CD86A]">
                            Verified
                          </span>
                        ) : (
                          <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">
                            Pending
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-zinc-500">
                        {sub.allComponents
                          ? "All components"
                          : `${sub.componentIds.length} selected components`}
                      </p>
                    </div>
                    <button
                      onClick={() => removeSubscriber(sub.id)}
                      className="rounded p-1.5 text-zinc-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {section === "templates" && (
          <div className="space-y-6">
            <div>
              <h2 className="text-lg font-semibold text-white">
                Templates and drafting
              </h2>
              <p className="mt-1 text-sm text-zinc-500">
                Create reusable incident and maintenance templates so your team
                can publish updates in seconds.
              </p>
            </div>

            <form
              onSubmit={createTemplate}
              className="rounded-xl border border-[#1f1f1f] bg-[#0a0a0a] p-5 space-y-3"
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  type="text"
                  required
                  value={tplName}
                  onChange={(e) => setTplName(e.target.value)}
                  placeholder="Template name (e.g. API Latency Spike)"
                  className="rounded-lg border border-[#262626] px-3 py-2 text-xs"
                />
                <select
                  value={tplType}
                  onChange={(e) =>
                    setTplType(
                      e.target.value as "incident" | "maintenance" | "notice"
                    )
                  }
                  className="rounded-lg border border-[#262626] bg-[#0a0a0a] px-3 py-2 text-xs"
                >
                  <option value="incident">Incident</option>
                  <option value="maintenance">Scheduled Maintenance</option>
                  <option value="notice">Notice</option>
                </select>
              </div>
              <input
                type="text"
                required
                value={tplTitle}
                onChange={(e) => setTplTitle(e.target.value)}
                placeholder="Default public incident title"
                className="w-full rounded-lg border border-[#262626] px-3 py-2 text-xs"
              />
              <textarea
                rows={3}
                required
                value={tplMessage}
                onChange={(e) => setTplMessage(e.target.value)}
                placeholder="Default public message body..."
                className="w-full rounded-lg border border-[#262626] px-3 py-2 text-xs"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  className="rounded-lg bg-[#1CD86A] text-black hover:bg-[#19c460] px-3.5 py-2 text-xs font-medium text-black hover:bg-[#19c460] cursor-pointer"
                >
                  Save template
                </button>
              </div>
            </form>

            <div className="divide-y divide-[#1a1a1a] rounded-xl border border-[#1f1f1f] bg-[#0a0a0a]">
              {data.templates.length === 0 ? (
                <div className="p-6 text-center text-xs text-zinc-500">
                  No templates yet.
                </div>
              ) : (
                data.templates.map((tpl) => (
                  <div
                    key={tpl.id}
                    className="flex items-start justify-between gap-4 p-4"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-white">
                          {tpl.name}
                        </span>
                        <span className="rounded bg-[#141414] px-1.5 py-0.5 text-[10px] font-medium capitalize text-zinc-400">
                          {tpl.type}
                        </span>
                      </div>
                      <p className="mt-1 text-xs font-medium text-zinc-300">
                        {tpl.title}
                      </p>
                      <p className="mt-0.5 text-xs text-zinc-500 line-clamp-2">
                        {tpl.message}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() => onUseTemplate(tpl)}
                        className="rounded-lg border border-[#1f1f1f] px-3 py-1.5 text-xs font-medium text-zinc-300 hover:bg-[#121212] cursor-pointer"
                      >
                        Use template
                      </button>
                      <button
                        onClick={() => deleteTemplate(tpl.id)}
                        className="rounded p-1.5 text-zinc-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {section === "widget_api" && (
          <div className="space-y-6">
            <div>
              <h2 className="text-lg font-semibold text-white">
                Widget API
              </h2>
              <p className="mt-1 text-sm text-zinc-500">
                Embed live status badges into your own app or documentation using
                the CORS-enabled JSON endpoint.
              </p>
            </div>

            <div className="rounded-xl border border-[#1f1f1f] bg-[#0a0a0a] p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">
                  Public JSON Endpoint
                </label>
                <div className="flex items-center gap-2">
                  <code className="flex-1 rounded-lg border border-[#1f1f1f] bg-[#121212] px-3 py-2 text-xs font-mono text-zinc-200 overflow-x-auto">
                    {widgetEndpoint}
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(widgetEndpoint);
                      setCopiedWidget(true);
                      setTimeout(() => setCopiedWidget(false), 2000);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#1f1f1f] px-3 py-2 text-xs font-medium text-zinc-300 hover:bg-[#121212] cursor-pointer"
                  >
                    {copiedWidget ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    Copy
                  </button>
                </div>
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-xs font-medium text-zinc-300 mb-1">
                  <Code2 className="h-3.5 w-3.5" />
                  JavaScript Snippet
                </label>
                <pre className="rounded-lg bg-zinc-950 p-4 text-xs text-emerald-300 overflow-x-auto">
                  {widgetSnippet}
                </pre>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
