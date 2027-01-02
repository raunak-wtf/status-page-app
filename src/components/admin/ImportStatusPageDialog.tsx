"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Loader2, X } from "lucide-react";
import type { ComponentGroup, ComponentRecord } from "@/db/schema";
import type { PagePatch } from "@/lib/status-import/apply";
import { duplicateChecker } from "@/lib/status-import/plan";
import type { ImportComponent, ImportPreview, Provider } from "@/lib/status-import/types";
import type { PageDetailPayload } from "./types";

const PROVIDER_NAMES: Record<Provider, string> = {
  "incident.io": "incident.io",
  statuspage: "Atlassian Statuspage",
  instatus: "Instatus",
  betterstack: "Better Stack",
};

const BRANDING = [
  { flag: "logo", label: "Logo", current: "logoUrl", image: true },
  { flag: "favicon", label: "Favicon", current: "faviconUrl", image: true },
  { flag: "terms", label: "Terms of service link", current: "termsOfServiceUrl", image: false },
  { flag: "privacy", label: "Privacy policy link", current: "privacyPolicyUrl", image: false },
] as const;

type BrandingFlag = (typeof BRANDING)[number]["flag"];

const checkboxClass = "h-3.5 w-3.5 shrink-0 accent-[#1CD86A] cursor-pointer disabled:cursor-default";

async function postJson(path: string, body: unknown) {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || "Request failed");
  return json;
}

export function ImportStatusPageDialog({
  data,
  onClose,
  onImported,
  onNotify,
}: {
  data: PageDetailPayload;
  onClose: () => void;
  onImported: (result: {
    groups: ComponentGroup[];
    components: ComponentRecord[];
    pagePatch: PagePatch;
  }) => void;
  onNotify: (msg: string, type?: "success" | "error") => void;
}) {
  const [url, setUrl] = useState("");
  const [source, setSource] = useState<{ url: string; preview: ImportPreview } | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [branding, setBranding] = useState<Record<BrandingFlag, boolean>>({
    logo: false,
    favicon: false,
    terms: false,
    privacy: false,
  });
  const [busy, setBusy] = useState<"preview" | "import" | null>(null);
  const [error, setError] = useState("");

  const endpoint = `/api/admin/pages/${data.page.id}/import`;
  const exists = duplicateChecker(data.groups, data.components);
  const preview = source?.preview;

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && busy !== "import") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [busy, onClose]);

  const brandingValue: Record<BrandingFlag, string> = {
    logo: (data.page.theme === "light" ? preview?.logoUrl : preview?.darkLogoUrl) ?? "",
    favicon: preview?.faviconUrl ?? "",
    terms: preview?.termsUrl ?? "",
    privacy: preview?.privacyUrl ?? "",
  };

  async function loadPreview(e: React.FormEvent) {
    e.preventDefault();
    setBusy("preview");
    setError("");
    setSource(null);
    try {
      const { preview: next } = (await postJson(`${endpoint}/preview`, { url })) as {
        preview: ImportPreview;
      };
      const ids = next.items.flatMap((item) => {
        const groupName = item.type === "group" ? item.name : "";
        const list = item.type === "group" ? item.components : [item];
        return list.filter((c) => !exists(groupName, c.name)).map((c) => c.sourceId);
      });
      setSelected(new Set(ids));
      setBranding({
        logo: Boolean(next.logoUrl),
        favicon: Boolean(next.faviconUrl),
        terms: Boolean(next.termsUrl),
        privacy: Boolean(next.privacyUrl),
      });
      setSource({ url, preview: next });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load that page");
    } finally {
      setBusy(null);
    }
  }

  async function runImport() {
    if (!source) return;
    setBusy("import");
    setError("");
    try {
      const result = await postJson(`${endpoint}/apply`, {
        url: source.url,
        componentIds: [...selected],
        ...branding,
      });
      onImported(result);
      const count = result.components.length;
      onNotify(count ? `Imported ${count} component${count === 1 ? "" : "s"}` : "Import finished");
      for (const warning of result.warnings as string[]) onNotify(warning, "error");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed");
      setBusy(null);
    }
  }

  function toggle(ids: string[], on: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  function componentRow(component: ImportComponent, groupName: string) {
    const duplicate = exists(groupName, component.name);
    return (
      <label
        key={component.sourceId}
        className={`flex items-center gap-2.5 px-3 py-2 text-xs ${
          duplicate ? "text-zinc-500" : "text-zinc-200 cursor-pointer hover:bg-[#111111]"
        } ${groupName ? "pl-8" : ""}`}
      >
        <input
          type="checkbox"
          className={checkboxClass}
          disabled={duplicate || busy !== null}
          checked={!duplicate && selected.has(component.sourceId)}
          onChange={(e) => toggle([component.sourceId], e.target.checked)}
        />
        <span className="min-w-0 flex-1 truncate">{component.name}</span>
        {duplicate && (
          <span className="rounded bg-[#1a1a1a] px-1.5 py-0.5 text-[10px]">Already added</span>
        )}
      </label>
    );
  }

  const nothingSelected = selected.size === 0 && !Object.values(branding).some(Boolean);

  // A portal, because an animated (transformed) ancestor would trap the fixed overlay.
  return createPortal(
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onClick={() => {
        if (busy !== "import") onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-title"
        className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-2xl border border-[#262626] bg-[#0a0a0a] text-white shadow-[0_24px_80px_rgba(0,0,0,0.85)] animate-fade-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 p-5 pb-3">
          <div>
            <h2 id="import-title" className="text-sm font-semibold">
              Import from status page
            </h2>
            <p className="mt-1 text-xs text-[#B9B9B5]">
              Paste the address of a current or old status page. Works with incident.io,
              Atlassian Statuspage, Instatus and Better Stack.
            </p>
          </div>
          <button
            type="button"
            disabled={busy === "import"}
            onClick={onClose}
            className="rounded-lg p-1 text-zinc-500 hover:bg-[#141414] hover:text-white cursor-pointer disabled:opacity-40"
            aria-label="Close dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={loadPreview} className="flex gap-2 px-5 pb-4">
          <input
            type="text"
            inputMode="url"
            autoFocus
            required
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://status.example.com/"
            aria-label="Status page URL"
            className="min-w-0 flex-1 rounded-lg border border-[#262626] bg-black px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-[#1CD86A] focus:outline-none"
          />
          <button
            type="submit"
            disabled={busy !== null}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#262626] bg-[#121212] px-3.5 py-2 text-xs font-medium text-zinc-200 hover:border-[#3c3c3c] hover:text-white cursor-pointer disabled:opacity-50"
          >
            {busy === "preview" && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Preview
          </button>
        </form>

        {error && (
          <p role="alert" className="mx-5 mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
            {error}
          </p>
        )}

        {preview && (
          <div className="min-h-0 space-y-4 overflow-y-auto px-5 pb-4">
            <p className="text-xs text-zinc-400">
              {preview.pageName} on {PROVIDER_NAMES[preview.provider]}
            </p>
            {preview.warnings.map((warning) => (
              <p key={warning} className="text-xs text-amber-300">
                {warning}
              </p>
            ))}

            <div className="divide-y divide-[#1a1a1a] rounded-xl border border-[#1f1f1f] bg-black/50">
              {preview.items.length === 0 && (
                <p className="p-4 text-xs text-zinc-500">This page lists no components.</p>
              )}
              {preview.items.map((item) => {
                if (item.type === "component") return componentRow(item, "");
                const ids = item.components
                  .filter((c) => !exists(item.name, c.name))
                  .map((c) => c.sourceId);
                const picked = ids.filter((id) => selected.has(id)).length;
                return (
                  <div key={item.sourceId}>
                    <label className="flex cursor-pointer items-center gap-2.5 px-3 py-2 text-xs font-semibold">
                      <input
                        type="checkbox"
                        className={checkboxClass}
                        disabled={ids.length === 0 || busy !== null}
                        checked={ids.length > 0 && picked === ids.length}
                        ref={(el) => {
                          if (el) el.indeterminate = picked > 0 && picked < ids.length;
                        }}
                        onChange={(e) => toggle(ids, e.target.checked)}
                      />
                      <span className="truncate">{item.name}</span>
                      <span className="font-normal text-zinc-500">group</span>
                    </label>
                    {item.components.map((c) => componentRow(c, item.name))}
                  </div>
                );
              })}
            </div>

            <div className="space-y-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                Branding and links
              </h3>
              {BRANDING.map(({ flag, label, current, image }) => {
                const value = brandingValue[flag];
                return (
                  <label key={flag} className="flex items-center gap-2.5 text-xs">
                    <input
                      type="checkbox"
                      className={checkboxClass}
                      disabled={!value || busy !== null}
                      checked={Boolean(value) && branding[flag]}
                      onChange={(e) =>
                        setBranding((prev) => ({ ...prev, [flag]: e.target.checked }))
                      }
                    />
                    <span className={value ? "text-zinc-200" : "text-zinc-600"}>{label}</span>
                    <span className="ml-auto flex min-w-0 items-center gap-2">
                      {!value ? (
                        <span className="text-zinc-600">Not found</span>
                      ) : (
                        <>
                          {data.page[current] && (
                            <span className="shrink-0 text-[10px] text-amber-300">
                              Replaces current
                            </span>
                          )}
                          {image ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={value}
                              alt={`${label} preview`}
                              referrerPolicy="no-referrer"
                              className={`h-7 max-w-[120px] rounded object-contain p-1 ${
                                data.page.theme === "light" ? "bg-white" : "bg-[#1a1a1a]"
                              }`}
                            />
                          ) : (
                            <span className="max-w-[200px] truncate text-zinc-500" title={value}>
                              {value}
                            </span>
                          )}
                        </>
                      )}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 border-t border-[#1a1a1a] p-4">
          {preview && (
            <span className="mr-auto text-xs text-zinc-500">{selected.size} selected</span>
          )}
          <button
            type="button"
            disabled={busy === "import"}
            onClick={onClose}
            className="rounded-lg border border-[#262626] bg-[#121212] px-3.5 py-2 text-xs font-medium text-zinc-300 hover:border-[#3c3c3c] hover:text-white cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!preview || nothingSelected || busy !== null}
            onClick={runImport}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1CD86A] px-4 py-2 text-xs font-semibold text-black hover:bg-[#19c460] cursor-pointer disabled:cursor-default disabled:opacity-50"
          >
            {busy === "import" && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Import
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
