"use client";

import { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  BarChart2,
  Check,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FolderPlus,
  GripVertical,
  Info,
  Minus,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import type { PagePatch } from "@/lib/status-import/apply";
import { ImportStatusPageDialog } from "./ImportStatusPageDialog";
import type { ConfirmDialogOptions } from "@/components/ui/ConfirmDialog";
import type { OptimisticRunner } from "./PageAdminClient";
import type { PageDetailPayload } from "./types";

export function ComponentsSettingsSection({
  data,
  onSavePagePatch,
  onConfirm,
  onNotify,
  onOptimistic,
  onMutateLocal,
  onImportedPage,
}: {
  data: PageDetailPayload;
  onSavePagePatch: (patch: Record<string, unknown>) => Promise<void>;
  onConfirm: (opts: ConfirmDialogOptions) => void;
  onNotify: (msg: string, type?: "success" | "error") => void;
  onOptimistic: OptimisticRunner;
  onMutateLocal: React.Dispatch<React.SetStateAction<PageDetailPayload>>;
  onImportedPage: (patch: PagePatch) => void;
}) {
  const [showImport, setShowImport] = useState(false);
  const [showAddComp, setShowAddComp] = useState(false);
  const [compName, setCompName] = useState("");
  const [compDesc, setCompDesc] = useState("");
  const [compGroupId, setCompGroupId] = useState<string>("");

  const [editingCompId, setEditingCompId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editDesc, setEditDesc] = useState("");

  const [showAddGroup, setShowAddGroup] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [busy, setBusy] = useState(false);

  async function addComponent(e: React.FormEvent) {
    e.preventDefault();
    const name = compName.trim();
    const description = compDesc.trim();
    const groupId = compGroupId || null;
    if (!name) return;

    const tempId = `temp_${Date.now()}`;
    const now = new Date();

    // Instant UI update
    onMutateLocal((prev) => ({
      ...prev,
      components: [
        ...prev.components,
        {
          id: tempId,
          statusPageId: prev.page.id,
          groupId,
          name,
          description,
          status: "operational",
          showUptime: true,
          isVisible: true,
          sortOrder: prev.components.length,
          startDate: now,
          createdAt: now,
          updatedAt: now,
        },
      ],
    }));
    setCompName("");
    setCompDesc("");
    setCompGroupId("");
    setShowAddComp(false);

    try {
      const res = await fetch(`/api/admin/pages/${data.page.id}/components`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, description, groupId }),
      });
      if (!res.ok) {
        onMutateLocal((prev) => ({
          ...prev,
          components: prev.components.filter((c) => c.id !== tempId),
        }));
        onNotify("Failed to add component", "error");
        return;
      }
      const { component } = await res.json();
      onMutateLocal((prev) => ({
        ...prev,
        components: prev.components.map((c) =>
          c.id === tempId ? component : c
        ),
      }));
      onNotify("Component added");
    } catch {
      onMutateLocal((prev) => ({
        ...prev,
        components: prev.components.filter((c) => c.id !== tempId),
      }));
      onNotify("Network error adding component", "error");
    }
  }

  function saveEditComponent(componentId: string) {
    const name = editName.trim();
    const description = editDesc.trim();
    if (!name) return;
    setEditingCompId(null);

    void onOptimistic(
      (prev) => ({
        ...prev,
        components: prev.components.map((c) =>
          c.id === componentId ? { ...c, name, description } : c
        ),
      }),
      () =>
        fetch(`/api/admin/pages/${data.page.id}/components/${componentId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name, description }),
        }),
      {
        successMessage: "Component updated",
        errorMessage: "Failed to update component",
      }
    );
  }

  async function addGroup(e: React.FormEvent) {
    e.preventDefault();
    const name = groupName.trim();
    if (!name) return;

    const tempId = `temp_grp_${Date.now()}`;
    const now = new Date();
    onMutateLocal((prev) => ({
      ...prev,
      groups: [
        ...prev.groups,
        {
          id: tempId,
          statusPageId: prev.page.id,
          name,
          description: "",
          collapsedByDefault: false,
          sortOrder: prev.groups.length,
          createdAt: now,
        },
      ],
    }));
    setGroupName("");
    setShowAddGroup(false);

    try {
      const res = await fetch(`/api/admin/pages/${data.page.id}/groups`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      if (!res.ok) {
        onMutateLocal((prev) => ({
          ...prev,
          groups: prev.groups.filter((g) => g.id !== tempId),
        }));
        onNotify("Failed to create group", "error");
        return;
      }
      const { group } = await res.json();
      onMutateLocal((prev) => ({
        ...prev,
        groups: prev.groups.map((g) => (g.id === tempId ? group : g)),
      }));
      onNotify("Component group created");
    } catch {
      onMutateLocal((prev) => ({
        ...prev,
        groups: prev.groups.filter((g) => g.id !== tempId),
      }));
      onNotify("Network error creating group", "error");
    }
  }

  function deleteGroup(groupId: string, name: string) {
    onConfirm({
      title: `Delete group "${name}"?`,
      description:
        "Components inside this group will not be deleted — they will simply move to the top level.",
      confirmLabel: "Delete group",
      variant: "danger",
      onConfirm: () => {
        void onOptimistic(
          (prev) => ({
            ...prev,
            groups: prev.groups.filter((g) => g.id !== groupId),
            components: prev.components.map((c) =>
              c.groupId === groupId ? { ...c, groupId: null } : c
            ),
          }),
          () =>
            fetch(`/api/admin/pages/${data.page.id}/groups?id=${groupId}`, {
              method: "DELETE",
            }),
          {
            successMessage: `Deleted group "${name}"`,
            errorMessage: "Failed to delete group",
          }
        );
      },
    });
  }

  function toggleComponentField(
    componentId: string,
    field: "isVisible" | "showUptime",
    value: boolean
  ) {
    void onOptimistic(
      (prev) => ({
        ...prev,
        components: prev.components.map((c) =>
          c.id === componentId ? { ...c, [field]: value } : c
        ),
      }),
      () =>
        fetch(`/api/admin/pages/${data.page.id}/components/${componentId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ [field]: value }),
        }),
      { errorMessage: "Failed to update component" }
    );
  }

  function assignComponentGroup(componentId: string, groupId: string) {
    const nextGroupId = groupId || null;
    void onOptimistic(
      (prev) => ({
        ...prev,
        components: prev.components.map((c) =>
          c.id === componentId ? { ...c, groupId: nextGroupId } : c
        ),
      }),
      () =>
        fetch(`/api/admin/pages/${data.page.id}/components/${componentId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ groupId: nextGroupId }),
        }),
      { errorMessage: "Failed to update group" }
    );
  }

  function deleteComponent(componentId: string, name: string) {
    onConfirm({
      title: `Delete "${name}"?`,
      description:
        "This removes the component from your status page and detaches it from future incidents. This action cannot be undone.",
      confirmLabel: "Delete component",
      variant: "danger",
      onConfirm: () => {
        void onOptimistic(
          (prev) => ({
            ...prev,
            components: prev.components.filter((c) => c.id !== componentId),
          }),
          () =>
            fetch(
              `/api/admin/pages/${data.page.id}/components/${componentId}`,
              { method: "DELETE" }
            ),
          {
            successMessage: `Deleted "${name}"`,
            errorMessage: "Failed to delete component",
          }
        );
      },
    });
  }

  function moveComponent(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= data.components.length) return;
    const reordered = [...data.components];
    const [item] = reordered.splice(index, 1);
    reordered.splice(target, 0, item);
    const updatedList = reordered.map((c, idx) => ({ ...c, sortOrder: idx }));

    void onOptimistic(
      (prev) => ({ ...prev, components: updatedList }),
      () =>
        fetch(`/api/admin/pages/${data.page.id}/components`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            items: updatedList.map((c) => ({ id: c.id, sortOrder: c.sortOrder })),
          }),
        }),
      { errorMessage: "Failed to reorder components" }
    );
  }

  const previewSamplePct = (99.9841).toFixed(data.page.uptimeDecimalPlaces);
  const previewBars = Array.from({ length: 68 });
  const previewIsDark = data.page.theme !== "light";

  return (
    <div className="space-y-8 animate-fade-up">
      <div>
        <h2 className="text-lg font-semibold tracking-[-0.02em] text-white">
          Components
        </h2>
        <p className="mt-1 text-sm text-[#B9B9B5]">
          Components help your customers understand what parts of your system are
          impacted. You can group components of similar types together.
        </p>
      </div>

      {/* Component Groups */}
      {data.groups.length > 0 && (
        <div className="space-y-2.5">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
            Groups
          </h3>
          <div className="flex flex-wrap gap-2">
            {data.groups.map((grp) => (
              <div
                key={grp.id}
                className="inline-flex items-center gap-2 rounded-lg border border-[#262626] bg-[#121212] px-3 py-1.5 text-xs font-medium text-zinc-200"
              >
                <span>{grp.name}</span>
                <button
                  type="button"
                  onClick={() => deleteGroup(grp.id, grp.name)}
                  className="text-zinc-500 hover:text-red-400 transition cursor-pointer"
                  title="Delete group"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Components List Card */}
      <div className="rounded-2xl border border-[#1f1f1f] bg-[#0a0a0a] p-5">
        <div className="divide-y divide-[#1a1a1a] rounded-xl border border-[#1f1f1f] bg-black/50">
          {data.components.length === 0 ? (
            <div className="p-8 text-center text-xs text-zinc-500">
              No components yet. Click &ldquo;Add component&rdquo; below to get
              started.
            </div>
          ) : (
            data.components.map((comp, idx) => {
              const isEditing = editingCompId === comp.id;
              return (
                <div
                  key={comp.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-[#111111] transition"
                >
                  {isEditing ? (
                    <div className="flex flex-1 flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="rounded-lg border border-[#262626] bg-black px-2.5 py-1.5 text-xs text-white focus:border-[#1CD86A] focus:outline-none"
                        placeholder="Component name"
                      />
                      <input
                        type="text"
                        value={editDesc}
                        onChange={(e) => setEditDesc(e.target.value)}
                        className="flex-1 min-w-[160px] rounded-lg border border-[#262626] bg-black px-2.5 py-1.5 text-xs text-white focus:border-[#1CD86A] focus:outline-none"
                        placeholder="Description (optional)"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => saveEditComponent(comp.id)}
                        className="rounded-lg bg-[#1CD86A] p-1.5 text-black hover:bg-[#19c460] cursor-pointer"
                        title="Save"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingCompId(null)}
                        className="rounded-lg border border-[#262626] p-1.5 text-zinc-400 hover:text-white cursor-pointer"
                        title="Cancel"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center gap-2.5 min-w-0">
                        <GripVertical className="h-4 w-4 text-zinc-600 shrink-0" />
                        <span className="text-sm font-medium text-white truncate">
                          {comp.name}
                        </span>
                        {comp.description && (
                          <span
                            title={comp.description}
                            className="text-zinc-500 hover:text-zinc-300"
                          >
                            <Info className="h-3.5 w-3.5" />
                          </span>
                        )}
                        {!comp.isVisible && (
                          <span className="rounded bg-[#1a1a1a] px-1.5 py-0.5 text-[10px] text-zinc-500">
                            Hidden
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1">
                        {data.groups.length > 0 && (
                          <select
                            value={comp.groupId || ""}
                            onChange={(e) =>
                              assignComponentGroup(comp.id, e.target.value)
                            }
                            className="mr-1 rounded-lg border border-[#262626] bg-[#0a0a0a] px-2 py-1 text-xs text-zinc-300 focus:border-[#1CD86A] focus:outline-none"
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
                          onClick={() => {
                            setEditingCompId(comp.id);
                            setEditName(comp.name);
                            setEditDesc(comp.description || "");
                          }}
                          className="rounded-lg p-1.5 text-zinc-500 hover:bg-[#1a1a1a] hover:text-white transition cursor-pointer"
                          title="Edit component"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveComponent(idx, -1)}
                          className="rounded-lg p-1.5 text-zinc-500 hover:bg-[#1a1a1a] hover:text-white disabled:opacity-25 transition cursor-pointer"
                          title="Move up"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === data.components.length - 1}
                          onClick={() => moveComponent(idx, 1)}
                          className="rounded-lg p-1.5 text-zinc-500 hover:bg-[#1a1a1a] hover:text-white disabled:opacity-25 transition cursor-pointer"
                          title="Move down"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            toggleComponentField(
                              comp.id,
                              "showUptime",
                              !comp.showUptime
                            )
                          }
                          className={`rounded-lg p-1.5 transition cursor-pointer ${
                            comp.showUptime
                              ? "text-zinc-200 hover:bg-[#1a1a1a]"
                              : "text-zinc-600 hover:bg-[#1a1a1a]"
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
                            toggleComponentField(
                              comp.id,
                              "isVisible",
                              !comp.isVisible
                            )
                          }
                          className={`rounded-lg p-1.5 transition cursor-pointer ${
                            comp.isVisible
                              ? "text-zinc-200 hover:bg-[#1a1a1a]"
                              : "text-zinc-600 hover:bg-[#1a1a1a]"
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
                          onClick={() => deleteComponent(comp.id, comp.name)}
                          className="rounded-lg p-1.5 text-zinc-500 hover:bg-red-500/10 hover:text-red-400 transition cursor-pointer"
                          title="Delete component"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Action buttons */}
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => {
              setShowAddComp((v) => !v);
              setShowAddGroup(false);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#262626] bg-[#121212] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#3c3c3c] hover:text-white transition cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5 text-[#1CD86A]" />
            Add component
          </button>
          <button
            type="button"
            onClick={() => {
              setShowAddGroup((v) => !v);
              setShowAddComp(false);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#262626] bg-[#121212] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#3c3c3c] hover:text-white transition cursor-pointer"
          >
            <FolderPlus className="h-3.5 w-3.5 text-zinc-400" />
            Add group
          </button>
          <button
            type="button"
            onClick={() => {
              setShowImport(true);
              setShowAddComp(false);
              setShowAddGroup(false);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#262626] bg-[#121212] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#3c3c3c] hover:text-white transition cursor-pointer"
          >
            <Download className="h-3.5 w-3.5 text-zinc-400" />
            Import from status page
          </button>
        </div>

        {showImport && (
          <ImportStatusPageDialog
            data={data}
            onClose={() => setShowImport(false)}
            onNotify={onNotify}
            onImported={({ groups, components, pagePatch }) => {
              onMutateLocal((prev) => ({
                ...prev,
                page: { ...prev.page, ...pagePatch },
                groups: [...prev.groups, ...groups],
                components: [...prev.components, ...components],
              }));
              onImportedPage(pagePatch);
            }}
          />
        )}

        {showAddComp && (
          <form
            onSubmit={addComponent}
            className="mt-4 rounded-xl border border-[#262626] bg-[#121212] p-4 space-y-3 animate-fade-up"
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                type="text"
                required
                value={compName}
                onChange={(e) => setCompName(e.target.value)}
                placeholder="Component name (e.g. Text Models)"
                className="rounded-lg border border-[#262626] bg-black px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-[#1CD86A] focus:outline-none"
              />
              <input
                type="text"
                value={compDesc}
                onChange={(e) => setCompDesc(e.target.value)}
                placeholder="Optional description"
                className="rounded-lg border border-[#262626] bg-black px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-[#1CD86A] focus:outline-none"
              />
            </div>
            {data.groups.length > 0 && (
              <select
                value={compGroupId}
                onChange={(e) => setCompGroupId(e.target.value)}
                className="rounded-lg border border-[#262626] bg-black px-3 py-2 text-xs text-zinc-200"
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
                className="rounded-lg border border-[#262626] bg-[#0a0a0a] px-3 py-1.5 text-xs font-medium text-zinc-300 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-[#1CD86A] px-3.5 py-1.5 text-xs font-semibold text-black hover:bg-[#19c460] disabled:opacity-50 cursor-pointer"
              >
                Add component
              </button>
            </div>
          </form>
        )}

        {showAddGroup && (
          <form
            onSubmit={addGroup}
            className="mt-4 flex items-center gap-2 rounded-xl border border-[#262626] bg-[#121212] p-3 animate-fade-up"
          >
            <input
              type="text"
              required
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder="Group name (e.g. Core Infrastructure)"
              className="flex-1 rounded-lg border border-[#262626] bg-black px-3 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:border-[#1CD86A] focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-[#1CD86A] px-3.5 py-1.5 text-xs font-semibold text-black hover:bg-[#19c460] cursor-pointer"
            >
              Add group
            </button>
          </form>
        )}

        {/* Historical Data Controls */}
        <div className="mt-8 space-y-6 border-t border-[#1a1a1a] pt-6">
          <div>
            <h3 className="text-sm font-semibold text-white">Historical Data</h3>
            <p className="mt-0.5 text-xs text-[#B9B9B5]">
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
                        ? "border-[#1CD86A] bg-[#1CD86A]/5 text-white"
                        : "border-[#1f1f1f] bg-black/50 text-zinc-400 hover:border-[#3c3c3c] hover:text-zinc-200"
                    }`}
                  >
                    <span
                      className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                        selected
                          ? "border-[#1CD86A] bg-[#1CD86A]"
                          : "border-zinc-600"
                      }`}
                    >
                      {selected && (
                        <span className="h-1.5 w-1.5 rounded-full bg-black" />
                      )}
                    </span>
                    <span>{opt.label}</span>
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
              <p className="mt-0.5 text-xs text-[#B9B9B5]">
                How many decimal places should we show for uptime?
              </p>
              <div className="mt-2.5 inline-flex items-center rounded-lg border border-[#262626] bg-black">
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
                  className="px-3 py-2 text-zinc-400 hover:bg-[#141414] hover:text-white disabled:opacity-30 cursor-pointer"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="w-10 text-center text-sm font-mono font-medium text-white">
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
                  className="px-3 py-2 text-zinc-400 hover:bg-[#141414] hover:text-white disabled:opacity-30 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Live Preview */}
          <div>
            <h3 className="text-sm font-semibold text-white mb-2.5">Preview</h3>
            <div
              className={`rounded-xl border p-5 ${
                previewIsDark
                  ? "border-[#1f1f1f] bg-black bg-dither-grid"
                  : "border-zinc-200 bg-[#f5f5f3]"
              }`}
            >
              <div
                className={`mx-auto max-w-xl divide-y rounded-xl border ${
                  previewIsDark
                    ? "divide-[#1a1a1a] border-[#1f1f1f] bg-[#0a0a0a]"
                    : "divide-zinc-100 border-zinc-200 bg-white"
                }`}
              >
                {(data.components.length > 0
                  ? data.components.slice(0, 4)
                  : [{ id: "demo", name: "Website", showUptime: true }]
                ).map((comp) => (
                  <div key={comp.id} className="p-4">
                    <div className="flex items-center justify-between text-xs">
                      <span
                        className={`flex items-center gap-2 font-medium ${
                          previewIsDark ? "text-white" : "text-zinc-900"
                        }`}
                      >
                        <CheckCircle2 className="h-4 w-4 text-[#1CD86A]" />
                        {comp.name}
                      </span>
                      {data.page.historyDisplayMode === "bars_and_percentage" &&
                        comp.showUptime && (
                          <span className="font-mono text-zinc-400">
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
                              className="h-4 flex-1 rounded-[2px] bg-[#1CD86A]"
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
