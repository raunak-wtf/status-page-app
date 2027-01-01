"use client";

import { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  BarChart2,
  CheckCircle2,
  Eye,
  EyeOff,
  FolderPlus,
  GripVertical,
  Info,
  Minus,
  Plus,
  Trash2,
} from "lucide-react";
import type { PageDetailPayload } from "./types";

export function ComponentsSettingsSection({
  data,
  onRefresh,
  onSavePagePatch,
}: {
  data: PageDetailPayload;
  onRefresh: () => Promise<void>;
  onSavePagePatch: (patch: Record<string, unknown>) => Promise<void>;
}) {
  const [showAddComp, setShowAddComp] = useState(false);
  const [compName, setCompName] = useState("");
  const [compDesc, setCompDesc] = useState("");
  const [compGroupId, setCompGroupId] = useState<string>("");

  const [showAddGroup, setShowAddGroup] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [busy, setBusy] = useState(false);

  async function addComponent(e: React.FormEvent) {
    e.preventDefault();
    if (!compName.trim()) return;
    setBusy(true);
    try {
      await fetch(`/api/admin/pages/${data.page.id}/components`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: compName.trim(),
          description: compDesc.trim(),
          groupId: compGroupId || null,
        }),
      });
      setCompName("");
      setCompDesc("");
      setCompGroupId("");
      setShowAddComp(false);
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function addGroup(e: React.FormEvent) {
    e.preventDefault();
    if (!groupName.trim()) return;
    setBusy(true);
    try {
      await fetch(`/api/admin/pages/${data.page.id}/groups`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: groupName.trim() }),
      });
      setGroupName("");
      setShowAddGroup(false);
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function deleteGroup(groupId: string) {
    if (!confirm("Delete this component group? Components inside will remain ungrouped.")) return;
    await fetch(`/api/admin/pages/${data.page.id}/groups?id=${groupId}`, {
      method: "DELETE",
    });
    await onRefresh();
  }

  async function toggleComponentField(
    componentId: string,
    field: "isVisible" | "showUptime",
    value: boolean
  ) {
    await fetch(`/api/admin/pages/${data.page.id}/components/${componentId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ [field]: value }),
    });
    await onRefresh();
  }

  async function assignComponentGroup(componentId: string, groupId: string) {
    await fetch(`/api/admin/pages/${data.page.id}/components/${componentId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ groupId: groupId || null }),
    });
    await onRefresh();
  }

  async function deleteComponent(componentId: string) {
    if (!confirm("Delete this component?")) return;
    await fetch(`/api/admin/pages/${data.page.id}/components/${componentId}`, {
      method: "DELETE",
    });
    await onRefresh();
  }

  async function moveComponent(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= data.components.length) return;
    const reordered = [...data.components];
    const [item] = reordered.splice(index, 1);
    reordered.splice(target, 0, item);

    await fetch(`/api/admin/pages/${data.page.id}/components`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        items: reordered.map((c, idx) => ({ id: c.id, sortOrder: idx })),
      }),
    });
    await onRefresh();
  }

  const previewSamplePct = (99.9841).toFixed(data.page.uptimeDecimalPlaces);
  const previewBars = Array.from({ length: 68 });

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-lg font-semibold text-white">Components</h2>
        <p className="mt-1 text-sm text-zinc-500">
          Components help your customers understand what parts of your system are
          impacted. You can group components of similar types together.
        </p>
      </div>

      {/* Component Groups */}
      {data.groups.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
            Groups
          </h3>
          <div className="flex flex-wrap gap-2">
            {data.groups.map((grp) => (
              <div
                key={grp.id}
                className="inline-flex items-center gap-2 rounded-lg border border-[#1f1f1f] bg-[#121212] px-3 py-1.5 text-xs font-medium text-zinc-200"
              >
                <span>{grp.name}</span>
                <button
                  onClick={() => deleteGroup(grp.id)}
                  className="text-zinc-400 hover:text-red-600 cursor-pointer"
                  title="Delete group"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Components List Card (matches incident.io screenshot) */}
      <div className="rounded-xl border border-[#1f1f1f] bg-[#0a0a0a] p-4">
        <div className="divide-y divide-[#1a1a1a] rounded-xl border border-[#1f1f1f]">
          {data.components.length === 0 ? (
            <div className="p-6 text-center text-xs text-zinc-500">
              No components yet. Click &ldquo;Add component&rdquo; below to get started.
            </div>
          ) : (
            data.components.map((comp, idx) => (
              <div
                key={comp.id}
                className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-3 hover:bg-[#121212] transition"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <GripVertical className="h-4 w-4 text-zinc-300 shrink-0" />
                  <span className="text-sm font-medium text-white truncate">
                    {comp.name}
                  </span>
                  {comp.description && (
                    <span
                      title={comp.description}
                      className="text-zinc-400 hover:text-zinc-400"
                    >
                      <Info className="h-3.5 w-3.5" />
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  {data.groups.length > 0 && (
                    <select
                      value={comp.groupId || ""}
                      onChange={(e) =>
                        assignComponentGroup(comp.id, e.target.value)
                      }
                      className="mr-1 rounded-md border border-[#1f1f1f] bg-[#0a0a0a] px-2 py-1 text-xs text-zinc-400"
                    >
                      <option value="">No group</option>
                      {data.groups.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                    </select>
                  )}
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveComponent(idx, -1)}
                    className="rounded p-1 text-zinc-400 hover:bg-[#141414] hover:text-zinc-300 disabled:opacity-30 cursor-pointer"
                    title="Move up"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === data.components.length - 1}
                    onClick={() => moveComponent(idx, 1)}
                    className="rounded p-1 text-zinc-400 hover:bg-[#141414] hover:text-zinc-300 disabled:opacity-30 cursor-pointer"
                    title="Move down"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      toggleComponentField(comp.id, "showUptime", !comp.showUptime)
                    }
                    className={`rounded p-1.5 transition cursor-pointer ${
                      comp.showUptime
                        ? "text-zinc-300 hover:bg-[#141414]"
                        : "text-zinc-300 hover:bg-[#141414]"
                    }`}
                    title={
                      comp.showUptime
                        ? "Uptime bars enabled (click to hide)"
                        : "Uptime bars hidden (click to show)"
                    }
                  >
                    <BarChart2 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      toggleComponentField(comp.id, "isVisible", !comp.isVisible)
                    }
                    className={`rounded p-1.5 transition cursor-pointer ${
                      comp.isVisible
                        ? "text-zinc-300 hover:bg-[#141414]"
                        : "text-zinc-300 hover:bg-[#141414]"
                    }`}
                    title={
                      comp.isVisible
                        ? "Visible on public page"
                        : "Hidden from public page"
                    }
                  >
                    {comp.isVisible ? (
                      <Eye className="h-4 w-4" />
                    ) : (
                      <EyeOff className="h-4 w-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteComponent(comp.id)}
                    className="rounded p-1.5 text-zinc-500 hover:bg-red-500/10 hover:text-red-600 cursor-pointer"
                    title="Delete component"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Action buttons */}
        <div className="mt-4 flex flex-wrap items-center gap-4">
          <button
            type="button"
            onClick={() => {
              setShowAddComp((v) => !v);
              setShowAddGroup(false);
            }}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-300 hover:text-white cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Add component
          </button>
          <button
            type="button"
            onClick={() => {
              setShowAddGroup((v) => !v);
              setShowAddComp(false);
            }}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-300 hover:text-white cursor-pointer"
          >
            <FolderPlus className="h-4 w-4" />
            Add group
          </button>
        </div>

        {showAddComp && (
          <form
            onSubmit={addComponent}
            className="mt-4 rounded-xl border border-[#1f1f1f] bg-[#121212] p-4 space-y-3"
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                type="text"
                required
                value={compName}
                onChange={(e) => setCompName(e.target.value)}
                placeholder="Component name (e.g. Text Models)"
                className="rounded-lg border border-[#262626] bg-[#0a0a0a] px-3 py-2 text-xs focus:border-[#1CD86A] focus:outline-none"
              />
              <input
                type="text"
                value={compDesc}
                onChange={(e) => setCompDesc(e.target.value)}
                placeholder="Optional description"
                className="rounded-lg border border-[#262626] bg-[#0a0a0a] px-3 py-2 text-xs focus:border-[#1CD86A] focus:outline-none"
              />
            </div>
            {data.groups.length > 0 && (
              <select
                value={compGroupId}
                onChange={(e) => setCompGroupId(e.target.value)}
                className="rounded-lg border border-[#262626] bg-[#0a0a0a] px-3 py-2 text-xs"
              >
                <option value="">No group (top level)</option>
                {data.groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    Group: {g.name}
                  </option>
                ))}
              </select>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddComp(false)}
                className="rounded-lg border border-[#1f1f1f] bg-[#0a0a0a] px-3 py-1.5 text-xs font-medium text-zinc-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-[#1CD86A] text-black hover:bg-[#19c460] px-3 py-1.5 text-xs font-medium text-black hover:bg-[#19c460] cursor-pointer"
              >
                Add component
              </button>
            </div>
          </form>
        )}

        {showAddGroup && (
          <form
            onSubmit={addGroup}
            className="mt-4 flex items-center gap-2 rounded-xl border border-[#1f1f1f] bg-[#121212] p-3"
          >
            <input
              type="text"
              required
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder="Group name (e.g. Core Infrastructure)"
              className="flex-1 rounded-lg border border-[#262626] bg-[#0a0a0a] px-3 py-1.5 text-xs focus:border-[#1CD86A] focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-[#1CD86A] text-black hover:bg-[#19c460] px-3 py-1.5 text-xs font-medium text-white cursor-pointer"
            >
              Add group
            </button>
          </form>
        )}

        {/* Historical Data Controls */}
        <div className="mt-8 space-y-6 border-t border-[#1a1a1a] pt-6">
          <div>
            <h3 className="text-sm font-semibold text-white">
              Historical Data
            </h3>
            <p className="mt-0.5 text-xs text-zinc-500">
              How should we show historical data for your components?
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              {[
                {
                  value: "bars_and_percentage",
                  label: "Coloured bars and uptime percentage",
                },
                { value: "bars_only", label: "Coloured bars only" },
                { value: "none", label: "Nothing" },
              ].map((opt) => {
                const selected = data.page.historyDisplayMode === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() =>
                      onSavePagePatch({ historyDisplayMode: opt.value })
                    }
                    className={`flex items-start gap-2.5 rounded-xl border p-3.5 text-left text-xs font-medium transition cursor-pointer ${
                      selected
                        ? "border-[#1CD86A] bg-[#0a0a0a] ring-1 ring-[#1CD86A]"
                        : "border-[#1f1f1f] bg-[#0a0a0a] hover:border-[#262626]"
                    }`}
                  >
                    <span
                      className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                        selected
                          ? "border-blue-600 bg-blue-600"
                          : "border-[#262626]"
                      }`}
                    >
                      {selected && (
                        <span className="h-1.5 w-1.5 rounded-full bg-[#0a0a0a]" />
                      )}
                    </span>
                    <span className="text-zinc-200">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Uptime decimal places stepper */}
          {data.page.historyDisplayMode === "bars_and_percentage" && (
            <div>
              <h3 className="text-sm font-semibold text-white">
                Uptime decimal places
              </h3>
              <p className="mt-0.5 text-xs text-zinc-500">
                How many decimal places should we show for uptime?
              </p>
              <div className="mt-2.5 inline-flex items-center rounded-lg border border-[#1f1f1f] bg-[#0a0a0a]">
                <button
                  type="button"
                  disabled={data.page.uptimeDecimalPlaces <= 0}
                  onClick={() =>
                    onSavePagePatch({
                      uptimeDecimalPlaces: Math.max(
                        0,
                        data.page.uptimeDecimalPlaces - 1
                      ),
                    })
                  }
                  className="px-3 py-2 text-zinc-400 hover:bg-[#121212] disabled:opacity-30 cursor-pointer"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="w-10 text-center text-sm font-medium text-white">
                  {data.page.uptimeDecimalPlaces}
                </span>
                <button
                  type="button"
                  disabled={data.page.uptimeDecimalPlaces >= 4}
                  onClick={() =>
                    onSavePagePatch({
                      uptimeDecimalPlaces: Math.min(
                        4,
                        data.page.uptimeDecimalPlaces + 1
                      ),
                    })
                  }
                  className="px-3 py-2 text-zinc-400 hover:bg-[#121212] disabled:opacity-30 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Live Preview */}
          <div>
            <h3 className="text-sm font-semibold text-white mb-2.5">
              Preview
            </h3>
            <div className="rounded-xl bg-[#141414] p-5">
              <div className="mx-auto max-w-xl divide-y divide-[#1a1a1a] rounded-xl border border-[#1f1f1f] bg-[#0a0a0a] shadow-xs">
                {(data.components.length > 0
                  ? data.components.slice(0, 4)
                  : [{ id: "demo", name: "Website", showUptime: true }]
                ).map((comp) => (
                  <div key={comp.id} className="p-4">
                    <div className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-2 font-medium text-white">
                        <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                        {comp.name}
                      </span>
                      {data.page.historyDisplayMode === "bars_and_percentage" &&
                        comp.showUptime && (
                          <span className="text-zinc-500">
                            {previewSamplePct}% uptime
                          </span>
                        )}
                    </div>
                    {data.page.historyDisplayMode !== "none" &&
                      comp.showUptime && (
                        <div className="mt-2.5 flex items-center gap-[2px]">
                          {previewBars.map((_, i) => (
                            <span
                              key={i}
                              className="h-4 flex-1 rounded-[2px] bg-[#1CD86A]/100"
                            />
                          ))}
                        </div>
                      )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
