"use client";

import { useState, useCallback, useRef } from "react";
import Link from "next/link";
import {
  ChevronDown,
  ChevronLeft,
  ExternalLink,
  PenLine,
} from "lucide-react";
import type { IncidentTemplate } from "@/db/schema";
import type { IncidentType } from "@/lib/status-types";
import type { PageDetailPayload } from "./types";
import { OverviewTab } from "./OverviewTab";
import { SettingsTab } from "./SettingsTab";
import { IncidentModal, type IncidentDraft } from "./IncidentModal";
import { ErrorsTab, type ErrorDraft } from "./ErrorsTab";
import { incidentDraftTitle } from "@/lib/monitoring-core";
import {
  ConfirmDialog,
  type ConfirmDialogOptions,
} from "@/components/ui/ConfirmDialog";
import { ToastStack, type ToastMessage } from "@/components/ui/Toast";

export type OptimisticRunner = (
  updater: (prev: PageDetailPayload) => PageDetailPayload,
  request: () => Promise<Response>,
  opts?: {
    successMessage?: string;
    errorMessage?: string;
  }
) => Promise<boolean>;

export function PageAdminClient({
  initialData,
  appUrl,
}: {
  initialData: PageDetailPayload;
  appUrl: string;
}) {
  const [data, setData] = useState<PageDetailPayload>(initialData);
  const dataRef = useRef<PageDetailPayload>(initialData);
  dataRef.current = data;
  const [tab, setTab] = useState<"overview" | "errors" | "settings">("settings");
  const [errorDraft, setErrorDraft] = useState<
    (IncidentDraft & { groupId: string }) | null
  >(null);
  const [errorsReload, setErrorsReload] = useState(0);
  const [showCreateMenu, setShowCreateMenu] = useState(false);
  const [composerState, setComposerState] = useState<{
    open: boolean;
    type: IncidentType;
    template?: IncidentTemplate | null;
  }>({ open: false, type: "incident", template: null });
  const [confirmOptions, setConfirmOptions] =
    useState<ConfirmDialogOptions | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const notify = useCallback(
    (message: string, type: "success" | "error" = "success") => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3200);
    },
    []
  );

  const askConfirm = useCallback((opts: ConfirmDialogOptions) => {
    setConfirmOptions(opts);
  }, []);

  const refresh = useCallback(async () => {
    const res = await fetch(`/api/admin/pages/${dataRef.current.page.id}`, {
      cache: "no-store",
    });
    if (res.ok) {
      const next = await res.json();
      setData(next);
    }
  }, []);

  const runOptimistic: OptimisticRunner = useCallback(
    async (updater, request, opts) => {
      const snapshot = dataRef.current;
      setData((prev) => updater(prev));
      try {
        const res = await request();
        if (!res.ok) {
          let errMsg = opts?.errorMessage || "Action failed. Changes reverted.";
          try {
            const body = await res.json();
            if (body?.error) errMsg = body.error;
          } catch {
            // ignore json parse error
          }
          setData(snapshot);
          notify(errMsg, "error");
          return false;
        }
        if (opts?.successMessage) {
          notify(opts.successMessage, "success");
        }
        return true;
      } catch {
        setData(snapshot);
        notify(opts?.errorMessage || "Network error. Changes reverted.", "error");
        return false;
      }
    },
    [notify]
  );

  function openErrorIncident({ groupId, kind, componentId }: ErrorDraft) {
    const component = data.components.find((c) => c.id === componentId);
    setErrorDraft({
      groupId,
      title: incidentDraftTitle(kind, component?.name),
      componentIds: component ? [component.id] : [],
    });
    setComposerState({ open: true, type: "incident", template: null });
  }

  async function linkIncident(groupId: string, incidentId: string) {
    const res = await fetch(
      `/api/admin/pages/${dataRef.current.page.id}/monitoring/groups/${groupId}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ incidentId }),
      }
    ).catch(() => null);
    if (!res?.ok) notify("Incident published, but not linked to the issue", "error");
    setErrorsReload((n) => n + 1);
  }

  const publicUrl = `${appUrl}/s/${data.page.slug}`;

  return (
    <div className="min-h-screen bg-black text-white">
      {/* Top Bar — Vercel Pure Dark + Cognix Green CTA */}
      <header className="sticky top-0 z-20 border-b border-[#1f1f1f] bg-black/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/admin"
              className="rounded-lg border border-transparent p-1.5 text-zinc-400 hover:border-[#262626] hover:bg-[#121212] hover:text-white transition"
              title="All status pages"
            >
              <ChevronLeft className="h-4 w-4" />
            </Link>
            <div className="flex flex-wrap items-baseline gap-2.5 min-w-0">
              <h1 className="truncate text-base font-medium tracking-[-0.02em] text-white">
                {data.page.name}
              </h1>
              <Link
                href={`/s/${data.page.slug}`}
                target="_blank"
                className="truncate text-xs font-mono text-zinc-500 hover:text-[#1CD86A] transition"
              >
                {publicUrl}
              </Link>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              href={`/s/${data.page.slug}`}
              target="_blank"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#262626] bg-[#0a0a0a] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#3c3c3c] hover:text-white transition"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Open page
            </Link>

            <div className="relative flex items-center">
              <button
                type="button"
                onClick={() =>
                  setComposerState({
                    open: true,
                    type: "incident",
                    template: null,
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-l-lg bg-[#1CD86A] px-3.5 py-1.5 text-xs font-semibold text-black hover:bg-[#19c460] transition cursor-pointer"
              >
                <PenLine className="h-3.5 w-3.5" />
                Create incident
              </button>
              <button
                type="button"
                onClick={() => setShowCreateMenu((v) => !v)}
                className="rounded-r-lg border-l border-black/20 bg-[#1CD86A] px-2 py-1.5 text-black hover:bg-[#19c460] transition cursor-pointer"
                aria-label="More create options"
              >
                <ChevronDown className="h-4 w-4" />
              </button>

              {showCreateMenu && (
                <div className="absolute right-0 top-full mt-1.5 w-52 rounded-xl border border-[#262626] bg-[#0a0a0a] py-1 shadow-2xl z-30 animate-fade-up">
                  <button
                    type="button"
                    onClick={() => {
                      setShowCreateMenu(false);
                      setComposerState({ open: true, type: "incident" });
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs text-zinc-200 hover:bg-[#141414] hover:text-white cursor-pointer"
                  >
                    Create incident
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowCreateMenu(false);
                      setComposerState({ open: true, type: "maintenance" });
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs text-zinc-200 hover:bg-[#141414] hover:text-white cursor-pointer"
                  >
                    Schedule maintenance
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowCreateMenu(false);
                      setComposerState({ open: true, type: "notice" });
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs text-zinc-200 hover:bg-[#141414] hover:text-white cursor-pointer"
                  >
                    Post notice
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Sub-nav tabs: Overview | Errors | Settings */}
        <div className="mx-auto flex max-w-6xl gap-6 px-6">
          <button
            type="button"
            onClick={() => setTab("overview")}
            className={`border-b-2 pb-2.5 text-sm font-medium transition cursor-pointer ${
              tab === "overview"
                ? "border-white text-white"
                : "border-transparent text-zinc-500 hover:text-zinc-200"
            }`}
          >
            Overview
          </button>
          <button
            type="button"
            onClick={() => setTab("errors")}
            className={`border-b-2 pb-2.5 text-sm font-medium transition cursor-pointer ${
              tab === "errors"
                ? "border-white text-white"
                : "border-transparent text-zinc-500 hover:text-zinc-200"
            }`}
          >
            Errors
          </button>
          <button
            type="button"
            onClick={() => setTab("settings")}
            className={`border-b-2 pb-2.5 text-sm font-medium transition cursor-pointer ${
              tab === "settings"
                ? "border-white text-white"
                : "border-transparent text-zinc-500 hover:text-zinc-200"
            }`}
          >
            Settings
          </button>
        </div>
      </header>

      <main className="px-6 pb-16">
        {tab === "overview" ? (
          <OverviewTab
            data={data}
            onRefresh={refresh}
            onOpenCreate={(type) =>
              setComposerState({ open: true, type, template: null })
            }
            onConfirm={askConfirm}
            onNotify={notify}
            onOptimistic={runOptimistic}
          />
        ) : tab === "errors" ? (
          <ErrorsTab
            pageId={data.page.id}
            appUrl={appUrl}
            components={data.components}
            reloadToken={errorsReload}
            onCreateIncident={openErrorIncident}
            onConfirm={askConfirm}
            onNotify={notify}
          />
        ) : (
          <SettingsTab
            data={data}
            appUrl={appUrl}
            onRefresh={refresh}
            onUseTemplate={(tpl) =>
              setComposerState({
                open: true,
                type: tpl.type as IncidentType,
                template: tpl,
              })
            }
            onConfirm={askConfirm}
            onNotify={notify}
            onOptimistic={runOptimistic}
            onMutateLocal={setData}
          />
        )}
      </main>

      {composerState.open && (
        <IncidentModal
          pageId={data.page.id}
          components={data.components}
          templates={data.templates}
          initialType={composerState.type}
          initialTemplate={composerState.template}
          initialDraft={errorDraft}
          onClose={() => {
            setErrorDraft(null);
            setComposerState({ open: false, type: "incident", template: null });
          }}
          onCreated={async (incidentId) => {
            if (errorDraft && incidentId) {
              await linkIncident(errorDraft.groupId, incidentId);
            }
            await refresh();
            notify("Published update to status page");
          }}
        />
      )}

      <ConfirmDialog
        options={confirmOptions}
        onClose={() => setConfirmOptions(null)}
      />

      <ToastStack
        toasts={toasts}
        onDismiss={(id) =>
          setToasts((prev) => prev.filter((t) => t.id !== id))
        }
      />
    </div>
  );
}
