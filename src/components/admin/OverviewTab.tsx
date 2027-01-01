"use client";

import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  MessageSquarePlus,
  Trash2,
  Wrench,
  Megaphone,
  Flag,
} from "lucide-react";
import type { EnrichedIncident, PageDetailPayload } from "./types";
import {
  COMPONENT_STATUS_META,
  INCIDENT_STATUS_OPTIONS,
  isIncidentActive,
  type ComponentStatus,
  type IncidentType,
} from "@/lib/status-types";
import { formatDateTime } from "@/lib/utils";

export function OverviewTab({
  data,
  onRefresh,
  onOpenCreate,
}: {
  data: PageDetailPayload;
  onRefresh: () => Promise<void>;
  onOpenCreate: (type: IncidentType) => void;
}) {
  const [updatingIncidentId, setUpdatingIncidentId] = useState<string | null>(
    null
  );
  const [updateStatus, setUpdateStatus] = useState("");
  const [updateMessage, setUpdateMessage] = useState("");
  const [notifySubs, setNotifySubs] = useState(true);
  const [restoreComps, setRestoreComps] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const activeIncidents = data.incidents.filter((i) =>
    isIncidentActive(i.status)
  );
  const pastIncidents = data.incidents.filter(
    (i) => !isIncidentActive(i.status)
  );
  const openReports = data.problemReports.filter((r) => r.status !== "resolved");

  async function handleComponentStatusChange(
    componentId: string,
    status: ComponentStatus
  ) {
    setBusyId(componentId);
    try {
      await fetch(`/api/admin/pages/${data.page.id}/components/${componentId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  }

  function startUpdate(inc: EnrichedIncident) {
    setUpdatingIncidentId(inc.id);
    const opts = INCIDENT_STATUS_OPTIONS[inc.type as IncidentType] || [];
    const nextOpt =
      opts.find((o) => o.value === "resolved" || o.value === "completed") ||
      opts[opts.length - 1];
    setUpdateStatus(nextOpt?.value || "resolved");
    setUpdateMessage("");
    setNotifySubs(true);
    setRestoreComps(true);
  }

  async function submitUpdate(incidentId: string) {
    if (!updateMessage.trim()) return;
    setBusyId(incidentId);
    try {
      await fetch(`/api/admin/pages/${data.page.id}/incidents/${incidentId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: updateStatus,
          message: updateMessage,
          notifySubscribers: notifySubs,
          restoreComponentsToOperational: restoreComps,
        }),
      });
      setUpdatingIncidentId(null);
      setUpdateMessage("");
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  }

  async function deleteIncident(incidentId: string) {
    if (!confirm("Delete this incident and all its updates?")) return;
    setBusyId(incidentId);
    try {
      await fetch(`/api/admin/pages/${data.page.id}/incidents/${incidentId}`, {
        method: "DELETE",
      });
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  }

  async function updateReportStatus(
    id: string,
    status: "open" | "acknowledged" | "resolved"
  ) {
    await fetch(`/api/admin/pages/${data.page.id}/reports`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
    await onRefresh();
  }

  return (
    <div className="mx-auto max-w-5xl space-y-8 py-6">
      {/* Active Incidents & Maintenance */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-zinc-900">
            Active Incidents & Scheduled Maintenance ({activeIncidents.length})
          </h2>
          <div className="flex items-center gap-2">
            <button
              onClick={() => onOpenCreate("maintenance")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 cursor-pointer"
            >
              <Wrench className="h-3.5 w-3.5 text-blue-600" />
              Schedule maintenance
            </button>
            <button
              onClick={() => onOpenCreate("notice")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 cursor-pointer"
            >
              <Megaphone className="h-3.5 w-3.5 text-zinc-600" />
              Post notice
            </button>
          </div>
        </div>

        {activeIncidents.length === 0 ? (
          <div className="rounded-xl border border-zinc-200 bg-white p-6 flex items-center gap-3 text-sm text-zinc-600">
            <CheckCircle2 className="h-5 w-5 text-emerald-500 shrink-0" />
            <span>No active incidents or scheduled maintenances right now.</span>
          </div>
        ) : (
          <div className="space-y-3">
            {activeIncidents.map((inc) => (
              <div
                key={inc.id}
                className="rounded-xl border border-zinc-200 bg-white p-5 shadow-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      {inc.type === "maintenance" ? (
                        <Wrench className="h-4 w-4 text-blue-500" />
                      ) : inc.type === "notice" ? (
                        <Megaphone className="h-4 w-4 text-zinc-500" />
                      ) : (
                        <AlertTriangle className="h-4 w-4 text-amber-500" />
                      )}
                      <h3 className="text-sm font-semibold text-zinc-900">
                        {inc.title}
                      </h3>
                      <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-[11px] font-medium capitalize text-zinc-700">
                        {inc.status.replace(/_/g, " ")}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-zinc-500">
                      Started {formatDateTime(inc.createdAt)}
                      {inc.scheduledFor &&
                        ` · Scheduled: ${formatDateTime(inc.scheduledFor)}`}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => startUpdate(inc)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 cursor-pointer"
                    >
                      <MessageSquarePlus className="h-3.5 w-3.5" />
                      Post update
                    </button>
                    <button
                      onClick={() => deleteIncident(inc.id)}
                      className="rounded-lg border border-zinc-200 p-1.5 text-zinc-400 hover:text-red-600 cursor-pointer"
                      title="Delete incident"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {inc.updates.length > 0 && (
                  <div className="mt-4 space-y-2 border-t border-zinc-100 pt-3">
                    {inc.updates.slice(0, 3).map((u) => (
                      <div key={u.id} className="text-xs text-zinc-700">
                        <span className="font-semibold capitalize text-zinc-900">
                          {u.status.replace(/_/g, " ")}
                        </span>
                        <span className="text-zinc-400">
                          {" "}
                          · {formatDateTime(u.createdAt)}
                        </span>
                        <p className="mt-0.5 text-zinc-600 whitespace-pre-wrap">
                          {u.message}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                {updatingIncidentId === inc.id && (
                  <div className="mt-4 rounded-xl border border-zinc-200 bg-zinc-50 p-4 space-y-3">
                    <div className="flex items-center gap-3">
                      <label className="text-xs font-medium text-zinc-700">
                        New status:
                      </label>
                      <select
                        value={updateStatus}
                        onChange={(e) => setUpdateStatus(e.target.value)}
                        className="rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs"
                      >
                        {(
                          INCIDENT_STATUS_OPTIONS[inc.type as IncidentType] || []
                        ).map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <textarea
                      rows={3}
                      value={updateMessage}
                      onChange={(e) => setUpdateMessage(e.target.value)}
                      placeholder="Write a clear update for your users..."
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs focus:border-zinc-900 focus:outline-none"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-4">
                        <label className="flex items-center gap-1.5 text-xs text-zinc-700">
                          <input
                            type="checkbox"
                            checked={notifySubs}
                            onChange={(e) => setNotifySubs(e.target.checked)}
                          />
                          Notify subscribers
                        </label>
                        {(updateStatus === "resolved" ||
                          updateStatus === "completed") && (
                          <label className="flex items-center gap-1.5 text-xs text-zinc-700">
                            <input
                              type="checkbox"
                              checked={restoreComps}
                              onChange={(e) =>
                                setRestoreComps(e.target.checked)
                              }
                            />
                            Restore affected components to Operational
                          </label>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setUpdatingIncidentId(null)}
                          className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={busyId === inc.id || !updateMessage.trim()}
                          onClick={() => submitUpdate(inc.id)}
                          className="rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
                        >
                          Publish update
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Quick Component Status Controls */}
      <section>
        <h2 className="text-sm font-semibold text-zinc-900 mb-3">
          Live Component Status ({data.components.length})
        </h2>
        <div className="divide-y divide-zinc-100 rounded-xl border border-zinc-200 bg-white">
          {data.components.length === 0 ? (
            <div className="p-5 text-xs text-zinc-500">
              No components configured yet. Go to Settings &rarr; Components to add
              them.
            </div>
          ) : (
            data.components.map((comp) => {
              const meta =
                COMPONENT_STATUS_META[comp.status as ComponentStatus] ||
                COMPONENT_STATUS_META.operational;
              return (
                <div
                  key={comp.id}
                  className="flex items-center justify-between gap-4 px-4 py-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`h-2.5 w-2.5 rounded-full shrink-0 ${meta.barClass}`}
                    />
                    <span className="truncate text-sm font-medium text-zinc-800">
                      {comp.name}
                    </span>
                    {!comp.isVisible && (
                      <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] text-zinc-500">
                        Hidden
                      </span>
                    )}
                  </div>

                  <select
                    disabled={busyId === comp.id}
                    value={comp.status}
                    onChange={(e) =>
                      handleComponentStatusChange(
                        comp.id,
                        e.target.value as ComponentStatus
                      )
                    }
                    className="rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs font-medium text-zinc-800 focus:border-zinc-900 focus:outline-none"
                  >
                    {(
                      Object.keys(COMPONENT_STATUS_META) as ComponentStatus[]
                    ).map((st) => (
                      <option key={st} value={st}>
                        {COMPONENT_STATUS_META[st].label}
                      </option>
                    ))}
                  </select>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Visitor Problem Reports */}
      {openReports.length > 0 && (
        <section>
          <h2 className="text-sm font-semibold text-zinc-900 mb-3 flex items-center gap-1.5">
            <Flag className="h-4 w-4 text-amber-500" />
            Visitor Problem Reports ({openReports.length})
          </h2>
          <div className="space-y-2.5">
            {openReports.map((rep) => (
              <div
                key={rep.id}
                className="rounded-xl border border-amber-200 bg-amber-50/40 p-4 flex items-start justify-between gap-4"
              >
                <div>
                  <p className="text-sm font-medium text-zinc-900">
                    {rep.summary}
                  </p>
                  {rep.details && (
                    <p className="mt-1 text-xs text-zinc-600 whitespace-pre-wrap">
                      {rep.details}
                    </p>
                  )}
                  <p className="mt-1.5 text-[11px] text-zinc-500">
                    {rep.reporterEmail || "Anonymous"} ·{" "}
                    {formatDateTime(rep.createdAt)}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {rep.status === "open" && (
                    <button
                      onClick={() => updateReportStatus(rep.id, "acknowledged")}
                      className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-50 cursor-pointer"
                    >
                      Acknowledge
                    </button>
                  )}
                  <button
                    onClick={() => updateReportStatus(rep.id, "resolved")}
                    className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-500 cursor-pointer"
                  >
                    Resolve
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Past Incidents */}
      {pastIncidents.length > 0 && (
        <section>
          <h2 className="text-sm font-semibold text-zinc-900 mb-3">
            Recent Resolved History
          </h2>
          <div className="divide-y divide-zinc-100 rounded-xl border border-zinc-200 bg-white">
            {pastIncidents.slice(0, 10).map((inc) => (
              <div
                key={inc.id}
                className="flex items-center justify-between gap-3 px-4 py-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-zinc-800">
                      {inc.title}
                    </span>
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium capitalize text-emerald-700">
                      {inc.status}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-500 flex items-center gap-1 mt-0.5">
                    <Clock className="h-3 w-3" />
                    {formatDateTime(inc.createdAt)}
                  </p>
                </div>
                <button
                  onClick={() => deleteIncident(inc.id)}
                  className="rounded-lg p-1.5 text-zinc-400 hover:text-red-600 cursor-pointer"
                  title="Delete"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
