"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { CheckCircle2, ChevronLeft, ChevronRight } from "lucide-react";
import type { StatusPage } from "@/db/schema";
import type { PublicIncidentItem } from "@/lib/public-page";
import { formatTimeOnly } from "@/lib/utils";

type FilterType = "all" | "incident" | "maintenance" | "notice";

export function HistoryClient({
  page,
  components,
  incidents,
  windowOffset,
  rangeLabel,
}: {
  page: StatusPage;
  components: { id: string; name: string }[];
  incidents: PublicIncidentItem[];
  windowOffset: number;
  rangeLabel: string;
}) {
  const isDark = page.theme !== "light";
  const [typeFilter, setTypeFilter] = useState<FilterType>("all");
  const [componentFilter, setComponentFilter] = useState<string>("all");

  // Compute the 4 months represented by this 90-day window
  const monthsInWindow = useMemo(() => {
    const daysWindow = page.historyDays || 90;
    const now = new Date();
    const endDate = new Date(
      now.getTime() - windowOffset * daysWindow * 86400_000
    );
    const months: { key: string; label: string; year: number; month: number }[] =
      [];
    for (let i = 0; i < 4; i++) {
      const d = new Date(
        Date.UTC(endDate.getUTCFullYear(), endDate.getUTCMonth() - i, 1)
      );
      months.push({
        key: `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(
          2,
          "0"
        )}`,
        label: d.toLocaleDateString("en-US", { month: "long", timeZone: "UTC" }),
        year: d.getUTCFullYear(),
        month: d.getUTCMonth(),
      });
    }
    return months;
  }, [page.historyDays, windowOffset]);

  const filtered = useMemo(() => {
    return incidents.filter((inc) => {
      if (typeFilter !== "all" && inc.type !== typeFilter) return false;
      if (
        componentFilter !== "all" &&
        !inc.componentIds.includes(componentFilter)
      ) {
        return false;
      }
      return true;
    });
  }, [incidents, typeFilter, componentFilter]);

  return (
    <div
      className={`min-h-screen ${
        isDark
          ? "bg-black bg-dither-glow text-white"
          : "bg-[#f7f7f6] text-zinc-900"
      }`}
    >
      <div className="mx-auto max-w-3xl px-4 py-10">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-4 mb-8">
          <Link href={`/s/${page.slug}`} className="flex items-center gap-3">
            {page.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={page.logoUrl}
                alt={page.name}
                className="h-8 max-w-[180px] object-contain"
              />
            ) : (
              <span className="text-xl font-medium tracking-tight">
                {page.name}
              </span>
            )}
          </Link>
          <Link
            href={`/s/${page.slug}`}
            className={`rounded-lg border px-3.5 py-2 text-xs font-medium transition ${
              isDark
                ? "border-zinc-800 bg-zinc-900 text-zinc-200 hover:bg-zinc-800"
                : "border-zinc-200 bg-white text-zinc-800 hover:bg-zinc-100"
            }`}
          >
            Back to live status
          </Link>
        </header>

        {/* Breadcrumb */}
        <div
          className={`flex items-center gap-2 text-xs mb-4 ${
            isDark ? "text-zinc-400" : "text-zinc-500"
          }`}
        >
          <Link href={`/s/${page.slug}`} className="hover:underline">
            {page.name}
          </Link>
          <span>/</span>
          <span className={isDark ? "text-zinc-200" : "text-zinc-900"}>
            History
          </span>
        </div>

        {/* Title & Date Range Pager */}
        <div className="flex flex-wrap items-center gap-4 mb-6">
          <h1 className="text-lg font-semibold">History</h1>
          <div
            className={`inline-flex items-center gap-1.5 text-xs ${
              isDark ? "text-zinc-400" : "text-zinc-500"
            }`}
          >
            <Link
              href={`/s/${page.slug}/history?offset=${windowOffset + 1}`}
              className="rounded p-0.5 hover:bg-zinc-800/60"
            >
              <ChevronLeft className="h-4 w-4" />
            </Link>
            <span>{rangeLabel}</span>
            {windowOffset > 0 ? (
              <Link
                href={`/s/${page.slug}/history?offset=${windowOffset - 1}`}
                className="rounded p-0.5 hover:bg-zinc-800/60"
              >
                <ChevronRight className="h-4 w-4" />
              </Link>
            ) : (
              <span className="p-0.5 opacity-30">
                <ChevronRight className="h-4 w-4" />
              </span>
            )}
          </div>
        </div>

        {/* Filter Bar (matches video 00:28-00:32) */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-8">
          <div
            className={`inline-flex rounded-lg border p-0.5 ${
              isDark
                ? "border-zinc-800 bg-[#121316]"
                : "border-zinc-200 bg-white"
            }`}
          >
            {(
              [
                { id: "all", label: "All" },
                { id: "incident", label: "Incidents" },
                { id: "maintenance", label: "Maintenance" },
                { id: "notice", label: "Notices" },
              ] as { id: FilterType; label: string }[]
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTypeFilter(t.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                  typeFilter === t.id
                    ? isDark
                      ? "bg-zinc-800 text-white"
                      : "bg-zinc-900 text-white"
                    : isDark
                    ? "text-zinc-400 hover:text-zinc-200"
                    : "text-zinc-600 hover:text-zinc-900"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {components.length > 0 && (
            <select
              value={componentFilter}
              onChange={(e) => setComponentFilter(e.target.value)}
              className={`rounded-lg border px-3 py-1.5 text-xs ${
                isDark
                  ? "border-zinc-800 bg-[#121316] text-zinc-200"
                  : "border-zinc-200 bg-white text-zinc-800"
              }`}
            >
              <option value="all">Filter components</option>
              {components.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Monthly Sections */}
        <div
          className={`divide-y ${
            isDark ? "divide-zinc-800/80" : "divide-zinc-200"
          }`}
        >
          {monthsInWindow.map((m) => {
            const monthItems = filtered.filter((inc) => {
              const d = new Date(inc.createdAt);
              return (
                d.getUTCFullYear() === m.year && d.getUTCMonth() === m.month
              );
            });

            return (
              <section key={m.key} className="py-6 first:pt-0">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-sm font-semibold">{m.label}</h2>
                  {monthItems.length === 0 && (
                    <span
                      className={`inline-flex items-center gap-1.5 text-xs ${
                        isDark ? "text-zinc-400" : "text-zinc-500"
                      }`}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                      No incidents reported
                    </span>
                  )}
                </div>

                {monthItems.length > 0 && (
                  <div className="space-y-3">
                    {monthItems.map((inc) => {
                      const d = new Date(inc.createdAt);
                      const dayNum = d.getDate();
                      const weekday = d.toLocaleDateString("en-US", {
                        weekday: "short",
                      });
                      const latestUpdate = inc.updates[0];

                      return (
                        <Link
                          key={inc.id}
                          href={`/s/${page.slug}/incidents/${inc.id}`}
                          className={`flex items-start justify-between gap-4 rounded-xl border p-4 transition ${
                            isDark
                              ? "border-zinc-800/90 bg-[#121316] hover:border-zinc-700"
                              : "border-zinc-200 bg-white hover:border-zinc-300"
                          }`}
                        >
                          <div className="flex items-start gap-4 min-w-0">
                            <div
                              className={`w-12 shrink-0 text-xs ${
                                isDark ? "text-zinc-400" : "text-zinc-500"
                              }`}
                            >
                              <span
                                className={`font-semibold ${
                                  isDark ? "text-zinc-200" : "text-zinc-900"
                                }`}
                              >
                                {dayNum}
                              </span>{" "}
                              {weekday}
                            </div>
                            <div className="min-w-0">
                              <h3 className="text-sm font-semibold truncate">
                                {inc.title}
                              </h3>
                              <p
                                className={`mt-0.5 text-xs line-clamp-2 ${
                                  isDark ? "text-zinc-400" : "text-zinc-600"
                                }`}
                              >
                                {latestUpdate?.message ||
                                  `Status: ${inc.status.replace(/_/g, " ")}`}
                              </p>
                            </div>
                          </div>
                          <span
                            className={`shrink-0 text-xs tabular-nums ${
                              isDark ? "text-zinc-500" : "text-zinc-400"
                            }`}
                          >
                            {formatTimeOnly(inc.createdAt)}
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
