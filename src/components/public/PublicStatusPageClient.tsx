"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Info,
  Wrench,
} from "lucide-react";
import type { ComponentGroup, StatusPage } from "@/db/schema";
import type {
  PublicComponentWithUptime,
  PublicIncidentItem,
} from "@/lib/public-page";
import {
  COMPONENT_STATUS_META,
  type ComponentStatus,
} from "@/lib/status-types";
import type { UptimeDayEntry } from "@/lib/uptime";
import { formatDateTime, formatShortDate } from "@/lib/utils";
import { SubscribeModal } from "./SubscribeModal";
import { ReportProblemModal } from "./ReportProblemModal";

function StatusIcon({
  status,
  className = "h-4 w-4",
}: {
  status: ComponentStatus;
  className?: string;
}) {
  if (status === "operational") {
    return <CheckCircle2 className={`${className} text-[#1CD86A]`} />;
  }
  if (status === "under_maintenance") {
    return <Wrench className={`${className} text-blue-500`} />;
  }
  if (status === "degraded_performance") {
    return <AlertTriangle className={`${className} text-yellow-500`} />;
  }
  if (status === "partial_outage") {
    return <AlertTriangle className={`${className} text-orange-500`} />;
  }
  return <AlertCircle className={`${className} text-red-500`} />;
}

function ComponentRow({
  comp,
  displayMode,
  isDark,
}: {
  comp: PublicComponentWithUptime;
  displayMode: string;
  isDark: boolean;
}) {
  const [hoveredDay, setHoveredDay] = useState<UptimeDayEntry | null>(null);

  return (
    <div className="px-5 py-4 relative">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <StatusIcon status={comp.status} className="h-4 w-4 shrink-0" />
          <span className="text-sm font-medium truncate">{comp.name}</span>
          {comp.description && (
            <span
              title={comp.description}
              className={isDark ? "text-zinc-500" : "text-zinc-400"}
            >
              <Info className="h-3.5 w-3.5" />
            </span>
          )}
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {comp.status !== "operational" && (
            <span
              className={`text-xs font-medium ${
                COMPONENT_STATUS_META[comp.status].textClass
              }`}
            >
              {COMPONENT_STATUS_META[comp.status].shortLabel}
            </span>
          )}
          {displayMode === "bars_and_percentage" && comp.showUptime && (
            <span
              className={`text-xs tabular-nums ${
                isDark ? "text-zinc-400" : "text-zinc-500"
              }`}
            >
              {comp.uptime.formattedUptime}% uptime
            </span>
          )}
        </div>
      </div>

      {displayMode !== "none" && comp.showUptime && (
        <div
          className="mt-2.5 relative"
          onMouseLeave={() => setHoveredDay(null)}
        >
          <div className="flex items-center gap-[2px] h-6">
            {comp.uptime.days.map((d) => {
              const barColor =
                COMPONENT_STATUS_META[d.status]?.barClass || "bg-emerald-500";
              return (
                <div
                  key={d.day}
                  onMouseEnter={() => setHoveredDay(d)}
                  className={`h-full flex-1 rounded-[2px] transition-all duration-150 cursor-pointer hover:scale-y-115 ${barColor} ${
                    hoveredDay && hoveredDay.day !== d.day
                      ? "opacity-55"
                      : "opacity-100"
                  }`}
                />
              );
            })}
          </div>

          {hoveredDay && (
            <div
              className={`mt-2 rounded-lg border px-3 py-2 text-xs shadow-lg ${
                isDark
                  ? "border-zinc-700 bg-zinc-900 text-zinc-200"
                  : "border-zinc-200 bg-white text-zinc-800"
              }`}
            >
              <div className="flex items-center justify-between gap-4">
                <span className="font-semibold">
                  {formatShortDate(hoveredDay.day + "T00:00:00Z")}
                </span>
                <span className={COMPONENT_STATUS_META[hoveredDay.status].textClass}>
                  {hoveredDay.incidents.length === 0
                    ? "No incidents"
                    : COMPONENT_STATUS_META[hoveredDay.status].label}
                </span>
              </div>
              {hoveredDay.incidents.length > 0 && (
                <ul className="mt-1 space-y-0.5 text-[11px] opacity-85">
                  {hoveredDay.incidents.map((inc) => (
                    <li key={inc.id}>• {inc.title}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function PublicStatusPageClient({
  page,
  groups,
  components,
  activeIncidents,
  overall,
  windowOffset,
  rangeLabel,
  appUrl,
  subscribedBanner,
}: {
  page: StatusPage;
  groups: ComponentGroup[];
  components: PublicComponentWithUptime[];
  activeIncidents: PublicIncidentItem[];
  overall: { status: ComponentStatus; title: string; subtitle: string };
  windowOffset: number;
  rangeLabel: string;
  appUrl: string;
  subscribedBanner?: string;
}) {
  const isDark = page.theme !== "light";
  const [showSubscribe, setShowSubscribe] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>(
    () =>
      Object.fromEntries(groups.map((g) => [g.id, g.collapsedByDefault]))
  );

  const bannerStyles: Record<
    ComponentStatus,
    { headerBg: string; border: string; iconColor: string }
  > = {
    operational: {
      headerBg: isDark ? "bg-[#0b7a3f]/25" : "bg-emerald-50",
      border: isDark ? "border-[#1CD86A]/30" : "border-emerald-200",
      iconColor: "text-[#1CD86A]",
    },
    under_maintenance: {
      headerBg: isDark ? "bg-blue-950/80" : "bg-blue-50",
      border: isDark ? "border-blue-800/60" : "border-blue-200",
      iconColor: "text-blue-400",
    },
    degraded_performance: {
      headerBg: isDark ? "bg-yellow-950/70" : "bg-yellow-50",
      border: isDark ? "border-yellow-700/60" : "border-yellow-200",
      iconColor: "text-yellow-400",
    },
    partial_outage: {
      headerBg: isDark ? "bg-orange-950/70" : "bg-orange-50",
      border: isDark ? "border-orange-700/60" : "border-orange-200",
      iconColor: "text-orange-400",
    },
    major_outage: {
      headerBg: isDark ? "bg-red-950/70" : "bg-red-50",
      border: isDark ? "border-red-700/60" : "border-red-200",
      iconColor: "text-red-400",
    },
  };

  const bStyle = bannerStyles[overall.status];
  const ungroupedComps = components.filter((c) => !c.groupId);

  return (
    <div
      className={`min-h-screen ${
        isDark
          ? "bg-black bg-dither-glow text-white"
          : "bg-[#f7f7f6] text-zinc-900"
      }`}
    >
      <div className="mx-auto max-w-3xl px-4 py-12">
        {/* Header matching Screenshot 3 */}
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

          <div className="flex items-center gap-2.5">
            {page.showReportProblem &&
              (page.supportUrl ? (
                <a
                  href={page.supportUrl}
                  target="_blank"
                  rel="noreferrer"
                  className={`rounded-lg border px-3.5 py-2 text-xs font-medium transition ${
                    isDark
                      ? "border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800"
                      : "border-zinc-300 bg-white text-zinc-800 hover:bg-zinc-100"
                  }`}
                >
                  Report a problem
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowReport(true)}
                  className={`rounded-lg border px-3.5 py-2 text-xs font-medium transition cursor-pointer ${
                    isDark
                      ? "border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800"
                      : "border-zinc-300 bg-white text-zinc-800 hover:bg-zinc-100"
                  }`}
                >
                  Report a problem
                </button>
              ))}

            {page.showSubscribeButton && (
              <button
                type="button"
                onClick={() => setShowSubscribe(true)}
                className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
                  isDark
                    ? "bg-white text-zinc-950 hover:bg-zinc-200"
                    : "bg-zinc-900 text-white hover:bg-zinc-800"
                }`}
              >
                Subscribe to updates
              </button>
            )}
          </div>
        </header>

        {subscribedBanner === "verified" && (
          <div className="mb-6 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-400">
            Your email subscription is confirmed. You will receive updates for{" "}
            {page.name}.
          </div>
        )}
        {subscribedBanner === "removed" && (
          <div className="mb-6 rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-3 text-xs text-zinc-300">
            You have been unsubscribed from {page.name} notifications.
          </div>
        )}

        {/* Overall Status Banner (Vercel Pure Dark + Cognix Green pulse) */}
        <section
          className={`overflow-hidden rounded-xl border mb-7 animate-fade-up ${bStyle.border}`}
        >
          <div className={`flex items-center justify-between gap-2.5 px-5 py-4 ${bStyle.headerBg}`}>
            <div className="flex items-center gap-3">
              {overall.status === "operational" ? (
                <span className="h-2.5 w-2.5 rounded-full bg-[#1CD86A] animate-status-pulse shrink-0" />
              ) : (
                <StatusIcon status={overall.status} className="h-5 w-5 shrink-0" />
              )}
              <h1 className="text-base font-medium tracking-[-0.02em]">
                {overall.status === "operational"
                  ? page.operationalTitle
                  : overall.title}
              </h1>
            </div>
            <span className="text-[11px] font-mono uppercase tracking-wider opacity-70">
              Live
            </span>
          </div>
          <div
            className={`px-5 py-4 text-sm ${
              isDark ? "bg-[#0a0a0a] text-[#B9B9B5]" : "bg-white text-zinc-600"
            }`}
          >
            {overall.status === "operational"
              ? page.operationalSubtitle
              : overall.subtitle}
          </div>
        </section>

        {/* Active Incidents & Maintenances */}
        {activeIncidents.length > 0 && (
          <section className="space-y-3 mb-7">
            {activeIncidents.map((inc) => (
              <Link
                key={inc.id}
                href={`/s/${page.slug}/incidents/${inc.id}`}
                className={`block rounded-xl border p-5 transition ${
                  isDark
                    ? "border-zinc-800 bg-[#121316] hover:border-zinc-700"
                    : "border-zinc-200 bg-white hover:border-zinc-300"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {inc.type === "maintenance" ? (
                      <Wrench className="h-4 w-4 text-blue-400" />
                    ) : (
                      <AlertTriangle className="h-4 w-4 text-amber-400" />
                    )}
                    <h2 className="text-sm font-semibold">{inc.title}</h2>
                  </div>
                  <span className="rounded-full bg-zinc-800/80 px-2.5 py-0.5 text-[11px] font-medium capitalize text-zinc-200">
                    {inc.status.replace(/_/g, " ")}
                  </span>
                </div>

                {inc.updates[0] && (
                  <p
                    className={`mt-2.5 text-xs leading-relaxed line-clamp-3 ${
                      isDark ? "text-zinc-300" : "text-zinc-600"
                    }`}
                  >
                    {inc.updates[0].message}
                  </p>
                )}

                <div
                  className={`mt-3 flex flex-wrap items-center gap-3 text-[11px] ${
                    isDark ? "text-zinc-500" : "text-zinc-400"
                  }`}
                >
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    Updated {formatDateTime(inc.updatedAt)}
                  </span>
                  {inc.componentNames.length > 0 && (
                    <span>Affects: {inc.componentNames.join(", ")}</span>
                  )}
                </div>
              </Link>
            ))}
          </section>
        )}

        {/* System Status Card */}
        <section
          className={`rounded-xl border animate-fade-up-delay-1 ${
            isDark
              ? "border-[#1f1f1f] bg-[#0a0a0a]/95 backdrop-blur-xs"
              : "border-zinc-200 bg-white"
          }`}
        >
          <div
            className={`flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4 ${
              isDark ? "border-zinc-800" : "border-zinc-200"
            }`}
          >
            <div className="flex items-center gap-3">
              <h2 className="text-sm font-semibold">System status</h2>
              <div
                className={`inline-flex items-center gap-1.5 text-xs ${
                  isDark ? "text-zinc-400" : "text-zinc-500"
                }`}
              >
                <Link
                  href={`/s/${page.slug}?offset=${windowOffset + 1}`}
                  className="rounded p-0.5 hover:bg-zinc-800/60"
                  title="Previous 90 days"
                >
                  <ChevronLeft className="h-4 w-4" />
                </Link>
                <span>{rangeLabel}</span>
                {windowOffset > 0 ? (
                  <Link
                    href={`/s/${page.slug}?offset=${windowOffset - 1}`}
                    className="rounded p-0.5 hover:bg-zinc-800/60"
                    title="Next 90 days"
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
          </div>

          <div
            className={`divide-y ${
              isDark ? "divide-zinc-800/80" : "divide-zinc-100"
            }`}
          >
            {ungroupedComps.map((comp) => (
              <ComponentRow
                key={comp.id}
                comp={comp}
                displayMode={page.historyDisplayMode}
                isDark={isDark}
              />
            ))}

            {groups.map((grp) => {
              const groupComps = components.filter((c) => c.groupId === grp.id);
              if (groupComps.length === 0) return null;
              const collapsed = collapsedGroups[grp.id] ?? false;
              return (
                <div key={grp.id}>
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsedGroups((prev) => ({
                        ...prev,
                        [grp.id]: !collapsed,
                      }))
                    }
                    className={`flex w-full items-center justify-between px-5 py-3.5 text-left text-sm font-semibold cursor-pointer ${
                      isDark ? "hover:bg-zinc-900/60" : "hover:bg-zinc-50"
                    }`}
                  >
                    <span>{grp.name}</span>
                    <ChevronDown
                      className={`h-4 w-4 transition-transform ${
                        collapsed ? "-rotate-90" : ""
                      }`}
                    />
                  </button>
                  {!collapsed && (
                    <div
                      className={`divide-y pl-3 ${
                        isDark ? "divide-zinc-800/60" : "divide-zinc-100"
                      }`}
                    >
                      {groupComps.map((comp) => (
                        <ComponentRow
                          key={comp.id}
                          comp={comp}
                          displayMode={page.historyDisplayMode}
                          isDark={isDark}
                        />
                      ))}
                    </div>
                  )}
                </div>
              );
            })}

            {components.length === 0 && (
              <div className="px-5 py-8 text-center text-xs text-zinc-500">
                No components have been published yet.
              </div>
            )}
          </div>
        </section>

        {/* View History Button (matches video!) */}
        <div className="mt-7 flex justify-center">
          <Link
            href={`/s/${page.slug}/history`}
            className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-xs font-medium transition ${
              isDark
                ? "border-zinc-800 bg-[#121316] text-zinc-200 hover:bg-zinc-800"
                : "border-zinc-200 bg-white text-zinc-800 hover:bg-zinc-100"
            }`}
          >
            <Calendar className="h-3.5 w-3.5" />
            View History
          </Link>
        </div>

        {/* Footer */}
        <footer
          className={`mt-10 text-center text-xs space-y-2 ${
            isDark ? "text-zinc-500" : "text-zinc-400"
          }`}
        >
          {page.customFooterText && <p>{page.customFooterText}</p>}
          <div className="flex items-center justify-center gap-3">
            {page.privacyPolicyUrl && (
              <a
                href={page.privacyPolicyUrl}
                target="_blank"
                rel="noreferrer"
                className="hover:underline"
              >
                Privacy policy
              </a>
            )}
            {page.privacyPolicyUrl && page.termsOfServiceUrl && <span>·</span>}
            {page.termsOfServiceUrl && (
              <a
                href={page.termsOfServiceUrl}
                target="_blank"
                rel="noreferrer"
                className="hover:underline"
              >
                Terms of service
              </a>
            )}
          </div>
          {!page.hidePoweredBy && (
            <p className="opacity-70">Open-source Status Page</p>
          )}
        </footer>
      </div>

      {showSubscribe && (
        <SubscribeModal
          pageSlug={page.slug}
          pageName={page.name}
          appUrl={appUrl}
          allowEmail={page.allowEmailSubscriptions}
          allowRss={page.allowRssSubscriptions}
          allowWebhook={page.allowWebhookSubscriptions}
          components={components.map((c) => ({ id: c.id, name: c.name }))}
          isDark={isDark}
          onClose={() => setShowSubscribe(false)}
        />
      )}

      {showReport && (
        <ReportProblemModal
          pageSlug={page.slug}
          components={components.map((c) => ({ id: c.id, name: c.name }))}
          isDark={isDark}
          onClose={() => setShowReport(false)}
        />
      )}
    </div>
  );
}
