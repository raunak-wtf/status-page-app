"use client";

import { useState, useCallback } from "react";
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
import { IncidentModal } from "./IncidentModal";

export function PageAdminClient({
  initialData,
  appUrl,
}: {
  initialData: PageDetailPayload;
  appUrl: string;
}) {
  const [data, setData] = useState<PageDetailPayload>(initialData);
  const [tab, setTab] = useState<"overview" | "settings">("settings");
  const [showCreateMenu, setShowCreateMenu] = useState(false);
  const [composerState, setComposerState] = useState<{
    open: boolean;
    type: IncidentType;
    template?: IncidentTemplate | null;
  }>({ open: false, type: "incident", template: null });

  const refresh = useCallback(async () => {
    const res = await fetch(`/api/admin/pages/${data.page.id}`, {
      cache: "no-store",
    });
    if (res.ok) {
      const next = await res.json();
      setData(next);
    }
  }, [data.page.id]);

  const publicUrl = `${appUrl}/s/${data.page.slug}`;

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900">
      {/* Top Bar matching incident.io screenshot */}
      <header className="sticky top-0 z-20 border-b border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/admin"
              className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
              title="All status pages"
            >
              <ChevronLeft className="h-4 w-4" />
            </Link>
            <div className="flex flex-wrap items-baseline gap-2.5 min-w-0">
              <h1 className="truncate text-base font-semibold text-zinc-900">
                {data.page.name}
              </h1>
              <Link
                href={`/s/${data.page.slug}`}
                target="_blank"
                className="truncate text-xs text-zinc-500 hover:text-zinc-800 hover:underline"
              >
                {publicUrl}
              </Link>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              href={`/s/${data.page.slug}`}
              target="_blank"
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50 transition"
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
                className="inline-flex items-center gap-1.5 rounded-l-lg bg-zinc-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 transition cursor-pointer"
              >
                <PenLine className="h-3.5 w-3.5" />
                Create status page incident
              </button>
              <button
                type="button"
                onClick={() => setShowCreateMenu((v) => !v)}
                className="rounded-r-lg border-l border-zinc-700 bg-zinc-900 px-2 py-1.5 text-white hover:bg-zinc-800 transition cursor-pointer"
                aria-label="More create options"
              >
                <ChevronDown className="h-4 w-4" />
              </button>

              {showCreateMenu && (
                <div className="absolute right-0 top-full mt-1.5 w-52 rounded-xl border border-zinc-200 bg-white py-1 shadow-lg z-30">
                  <button
                    type="button"
                    onClick={() => {
                      setShowCreateMenu(false);
                      setComposerState({ open: true, type: "incident" });
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs text-zinc-800 hover:bg-zinc-50 cursor-pointer"
                  >
                    Create incident
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowCreateMenu(false);
                      setComposerState({ open: true, type: "maintenance" });
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs text-zinc-800 hover:bg-zinc-50 cursor-pointer"
                  >
                    Schedule maintenance
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowCreateMenu(false);
                      setComposerState({ open: true, type: "notice" });
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs text-zinc-800 hover:bg-zinc-50 cursor-pointer"
                  >
                    Post notice
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Sub-nav tabs: Overview | Settings */}
        <div className="mx-auto flex max-w-6xl gap-6 px-6">
          <button
            type="button"
            onClick={() => setTab("overview")}
            className={`border-b-2 pb-2.5 text-sm font-medium transition cursor-pointer ${
              tab === "overview"
                ? "border-zinc-900 text-zinc-900"
                : "border-transparent text-zinc-500 hover:text-zinc-800"
            }`}
          >
            Overview
          </button>
          <button
            type="button"
            onClick={() => setTab("settings")}
            className={`border-b-2 pb-2.5 text-sm font-medium transition cursor-pointer ${
              tab === "settings"
                ? "border-zinc-900 text-zinc-900"
                : "border-transparent text-zinc-500 hover:text-zinc-800"
            }`}
          >
            Settings
          </button>
        </div>
      </header>

      <main className="px-6">
        {tab === "overview" ? (
          <OverviewTab
            data={data}
            onRefresh={refresh}
            onOpenCreate={(type) =>
              setComposerState({ open: true, type, template: null })
            }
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
          onClose={() =>
            setComposerState({ open: false, type: "incident", template: null })
          }
          onCreated={refresh}
        />
      )}
    </div>
  );
}
