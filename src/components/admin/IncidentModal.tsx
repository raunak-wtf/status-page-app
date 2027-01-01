"use client";

import { useState } from "react";
import { X, Loader2 } from "lucide-react";
import type { ComponentRecord, IncidentTemplate } from "@/db/schema";
import {
  COMPONENT_STATUS_META,
  INCIDENT_STATUS_OPTIONS,
  type ComponentStatus,
  type IncidentImpact,
  type IncidentType,
} from "@/lib/status-types";

export function IncidentModal({
  pageId,
  components,
  templates,
  initialType = "incident",
  initialTemplate,
  onClose,
  onCreated,
}: {
  pageId: string;
  components: ComponentRecord[];
  templates: IncidentTemplate[];
  initialType?: IncidentType;
  initialTemplate?: IncidentTemplate | null;
  onClose: () => void;
  onCreated: () => void;
}) {
  const [type, setType] = useState<IncidentType>(
    (initialTemplate?.type as IncidentType) || initialType
  );
  const [title, setTitle] = useState(initialTemplate?.title || "");
  const [status, setStatus] = useState(
    initialTemplate?.status ||
      INCIDENT_STATUS_OPTIONS[
        (initialTemplate?.type as IncidentType) || initialType
      ][0].value
  );
  const [impact, setImpact] = useState<IncidentImpact>(
    (initialTemplate?.impact as IncidentImpact) ||
      (initialType === "maintenance" ? "maintenance" : "minor")
  );
  const [message, setMessage] = useState(initialTemplate?.message || "");
  const [scheduledFor, setScheduledFor] = useState("");
  const [scheduledUntil, setScheduledUntil] = useState("");
  const [notifySubscribers, setNotifySubscribers] = useState(true);

  const [selectedComponents, setSelectedComponents] = useState<
    Record<string, ComponentStatus>
  >(() => {
    const map: Record<string, ComponentStatus> = {};
    if (initialTemplate?.componentIds) {
      for (const cid of initialTemplate.componentIds) {
        map[cid] =
          initialTemplate.type === "maintenance"
            ? "under_maintenance"
            : "degraded_performance";
      }
    }
    return map;
  });

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handleTypeChange(nextType: IncidentType) {
    setType(nextType);
    setStatus(INCIDENT_STATUS_OPTIONS[nextType][0].value);
    if (nextType === "maintenance") {
      setImpact("maintenance");
    } else if (impact === "maintenance") {
      setImpact("minor");
    }
  }

  function applyTemplate(tplId: string) {
    const tpl = templates.find((t) => t.id === tplId);
    if (!tpl) return;
    setType(tpl.type as IncidentType);
    setTitle(tpl.title);
    setStatus(tpl.status);
    setImpact(tpl.impact as IncidentImpact);
    setMessage(tpl.message);
    const nextMap: Record<string, ComponentStatus> = {};
    for (const cid of tpl.componentIds) {
      nextMap[cid] =
        tpl.type === "maintenance"
          ? "under_maintenance"
          : "degraded_performance";
    }
    setSelectedComponents(nextMap);
  }

  function toggleComponent(componentId: string) {
    setSelectedComponents((prev) => {
      const next = { ...prev };
      if (next[componentId]) {
        delete next[componentId];
      } else {
        next[componentId] =
          type === "maintenance" ? "under_maintenance" : "degraded_performance";
      }
      return next;
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/pages/${pageId}/incidents`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type,
          title,
          status,
          impact,
          message,
          scheduledFor: scheduledFor ? new Date(scheduledFor).toISOString() : null,
          scheduledUntil: scheduledUntil
            ? new Date(scheduledUntil).toISOString()
            : null,
          notifySubscribers,
          components: Object.entries(selectedComponents).map(
            ([componentId, componentStatus]) => ({
              componentId,
              componentStatus,
            })
          ),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to publish");
        return;
      }
      onCreated();
      onClose();
    } catch {
      setError("Network error while creating incident");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
      <div className="my-8 w-full max-w-2xl rounded-2xl bg-white p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-100 pb-4 mb-4">
          <h2 className="text-base font-semibold text-zinc-900">
            Create status page{" "}
            {type === "maintenance"
              ? "maintenance"
              : type === "notice"
              ? "notice"
              : "incident"}
          </h2>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-lg border border-zinc-200 bg-zinc-50 p-0.5">
              {(["incident", "maintenance", "notice"] as IncidentType[]).map(
                (t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => handleTypeChange(t)}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition cursor-pointer ${
                      type === t
                        ? "bg-white text-zinc-900 shadow-xs"
                        : "text-zinc-600 hover:text-zinc-900"
                    }`}
                  >
                    {t}
                  </button>
                )
              )}
            </div>

            {templates.length > 0 && (
              <select
                defaultValue=""
                onChange={(e) => applyTemplate(e.target.value)}
                className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs text-zinc-700"
              >
                <option value="" disabled>
                  Fill from template...
                </option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-700 mb-1">
              Title
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                type === "maintenance"
                  ? "Scheduled database upgrade"
                  : "Elevated API error rates"
              }
              className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
              >
                {INCIDENT_STATUS_OPTIONS[type].map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1">
                Impact
              </label>
              <select
                value={impact}
                onChange={(e) => setImpact(e.target.value as IncidentImpact)}
                className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
              >
                <option value="none">None</option>
                <option value="minor">Minor</option>
                <option value="major">Major</option>
                <option value="critical">Critical</option>
                <option value="maintenance">Maintenance</option>
              </select>
            </div>
          </div>

          {type === "maintenance" && (
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-blue-100 bg-blue-50/50 p-3">
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Scheduled Start
                </label>
                <input
                  type="datetime-local"
                  value={scheduledFor}
                  onChange={(e) => setScheduledFor(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Scheduled End
                </label>
                <input
                  type="datetime-local"
                  value={scheduledUntil}
                  onChange={(e) => setScheduledUntil(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-zinc-700 mb-1">
              Message
            </label>
            <textarea
              required
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="We are investigating an issue affecting..."
              className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
            />
          </div>

          {components.length > 0 && (
            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-2">
                Affected Components
              </label>
              <div className="max-h-48 overflow-y-auto divide-y divide-zinc-100 rounded-xl border border-zinc-200">
                {components.map((comp) => {
                  const isChecked = Boolean(selectedComponents[comp.id]);
                  return (
                    <div
                      key={comp.id}
                      className="flex items-center justify-between gap-3 px-3 py-2"
                    >
                      <label className="flex items-center gap-2.5 text-xs font-medium text-zinc-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleComponent(comp.id)}
                          className="rounded border-zinc-300"
                        />
                        {comp.name}
                      </label>
                      {isChecked && (
                        <select
                          value={selectedComponents[comp.id]}
                          onChange={(e) =>
                            setSelectedComponents((prev) => ({
                              ...prev,
                              [comp.id]: e.target.value as ComponentStatus,
                            }))
                          }
                          className="rounded-md border border-zinc-200 bg-zinc-50 px-2 py-1 text-xs"
                        >
                          {(
                            Object.keys(
                              COMPONENT_STATUS_META
                            ) as ComponentStatus[]
                          ).map((st) => (
                            <option key={st} value={st}>
                              {COMPONENT_STATUS_META[st].label}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <label className="flex items-center gap-2 text-xs text-zinc-700 cursor-pointer">
            <input
              type="checkbox"
              checked={notifySubscribers}
              onChange={(e) => setNotifySubscribers(e.target.checked)}
              className="rounded border-zinc-300"
            />
            Notify email & webhook subscribers immediately
          </label>

          <div className="flex justify-end gap-2 border-t border-zinc-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-zinc-200 px-4 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Publish {type}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
