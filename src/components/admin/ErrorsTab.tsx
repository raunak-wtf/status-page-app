"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Copy, Loader2, RefreshCw, Trash2 } from "lucide-react";
import type { ComponentRecord } from "@/db/schema";
import type { ConfirmDialogOptions } from "@/components/ui/ConfirmDialog";
import { formatDateTime } from "@/lib/utils";

type Range = "24h" | "7d" | "30d";
type GroupStatus = "open" | "resolved" | "ignored";

interface Project {
  id: string;
  name: string;
  componentId: string | null;
  keyPrefix: string;
  revokedAt: string | null;
  lastUsedAt: string | null;
}

interface Group {
  id: string;
  projectId: string;
  kind: "error" | "request";
  level: string;
  message: string;
  stack?: string;
  url: string;
  method: string;
  statusCode: number | null;
  environment: string;
  release: string;
  count: number;
  firstSeenAt: string;
  lastSeenAt: string;
  status: GroupStatus;
  incidentId: string | null;
}

interface Occurrence {
  id: string;
  occurredAt: string;
  count: number;
  message: string;
  url: string;
  statusCode: number | null;
  environment: string;
  release: string;
}

interface Stats {
  series: {
    start: string;
    errors: number;
    failedRequests: number;
    failureRate: number | null;
  }[];
  totals: {
    errors: number;
    failedRequests: number;
    totalRequests: number;
    failureRate: number | null;
  };
}

export interface ErrorDraft {
  groupId: string;
  kind: Group["kind"];
  componentId: string | null;
}

const card = "rounded-xl border border-[#1f1f1f] bg-[#0a0a0a] p-4";
const input =
  "rounded-lg border border-[#262626] bg-black px-3 py-1.5 text-xs text-zinc-200 focus:border-[#1CD86A] focus:outline-none";
const button =
  "inline-flex items-center gap-1.5 rounded-lg border border-[#262626] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#3c3c3c] hover:text-white disabled:opacity-50 cursor-pointer";
const primary =
  "inline-flex items-center gap-1.5 rounded-lg bg-[#1CD86A] px-3.5 py-1.5 text-xs font-semibold text-black hover:bg-[#19c460] disabled:opacity-50 cursor-pointer";

const percent = (rate: number | null) =>
  rate === null ? "n/a" : `${(rate * 100).toFixed(rate < 0.1 ? 2 : 1)}%`;

async function readJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: "no-store", ...init });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error || "Request failed");
  return body as T;
}

const json = (method: string, body: object): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

function snippets(appUrl: string, key: string) {
  return [
    {
      label: "Browser",
      code: `<script src="${appUrl}/sp-monitor.js" data-key="${key}"></script>`,
    },
    {
      label: "Node 18+",
      code: `// curl -o sp-monitor.js ${appUrl}/sp-monitor.js
const monitor = require("./sp-monitor.js");
monitor.init({ key: "${key}", endpoint: "${appUrl}/api/ingest" });
// monitor.captureError(err);`,
    },
    {
      label: "curl",
      code: `curl -X POST ${appUrl}/api/ingest -H "Authorization: Bearer ${key}" -H "Content-Type: application/json" -d '{"events":[{"type":"error","message":"Something broke"}]}'`,
    },
  ];
}

export function ErrorsTab({
  pageId,
  appUrl,
  components,
  reloadToken,
  onCreateIncident,
  onConfirm,
  onNotify,
}: {
  pageId: string;
  appUrl: string;
  components: ComponentRecord[];
  reloadToken: number;
  onCreateIncident: (draft: ErrorDraft) => void;
  onConfirm: (opts: ConfirmDialogOptions) => void;
  onNotify: (msg: string, type?: "success" | "error") => void;
}) {
  const base = `/api/admin/pages/${pageId}/monitoring`;
  const [range, setRange] = useState<Range>("24h");
  const [projectId, setProjectId] = useState("");
  const [status, setStatus] = useState<GroupStatus | "">("open");
  const [projects, setProjects] = useState<Project[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [stats, setStats] = useState<Stats | null>(null);
  const [detail, setDetail] = useState<{ group: Group; events: Occurrence[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [name, setName] = useState("");
  const [componentId, setComponentId] = useState("");
  const [creating, setCreating] = useState(false);
  const [newKey, setNewKey] = useState("");
  const latestLoad = useRef(0);

  const load = useCallback(async () => {
    const run = ++latestLoad.current;
    setLoading(true);
    const query = new URLSearchParams({ range, projectId });
    try {
      const [p, g, s] = await Promise.all([
        readJson<{ projects: Project[] }>(`${base}/projects`),
        readJson<{ groups: Group[]; truncated: boolean }>(`${base}/groups?${query}&status=${status}`),
        readJson<Stats>(`${base}/stats?${query}`),
      ]);
      if (run !== latestLoad.current) return; // a newer filter won
      setProjects(p.projects);
      setGroups(g.groups);
      setTruncated(g.truncated);
      setStats(s);
      setLoadError("");
    } catch (err) {
      if (run !== latestLoad.current) return;
      setLoadError(err instanceof Error ? err.message : "Failed to load");
    }
    setLoading(false);
  }, [base, range, projectId, status]);

  useEffect(() => {
    load();
  }, [load, reloadToken]);

  // The open detail may have been linked to a newly created incident.
  useEffect(() => {
    setDetail(null);
  }, [reloadToken]);

  const fail = (err: unknown) =>
    onNotify(err instanceof Error ? err.message : "Request failed", "error");

  const copy = (value: string) =>
    navigator.clipboard
      .writeText(value)
      .then(() => onNotify("Copied"))
      .catch(() => onNotify("Could not copy", "error"));

  async function createProject(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    try {
      const body = await readJson<{ key: string }>(
        `${base}/projects`,
        json("POST", { name, componentId: componentId || null })
      );
      setNewKey(body.key);
      setName("");
      await load();
    } catch (err) {
      fail(err);
    }
    setCreating(false);
  }

  function changeProject(project: Project, action: "revoke" | "delete") {
    onConfirm({
      title: action === "revoke" ? `Revoke key for ${project.name}?` : `Delete ${project.name}?`,
      description:
        action === "revoke"
          ? "Apps using this key will be rejected. Collected errors are kept. This cannot be undone."
          : "The key and every error, occurrence and statistic of this project are deleted.",
      confirmLabel: action === "revoke" ? "Revoke key" : "Delete project",
      variant: "danger",
      onConfirm: async () => {
        try {
          await readJson(`${base}/projects/${project.id}`, {
            method: action === "revoke" ? "PATCH" : "DELETE",
          });
          setNewKey("");
          setDetail(null);
          if (action === "delete" && projectId === project.id) setProjectId("");
          else await load();
          onNotify(action === "revoke" ? "Key revoked" : "Project deleted");
        } catch (err) {
          fail(err);
        }
      },
    });
  }

  function deleteByStatus(target: GroupStatus, once = false) {
    const scope = projectId ? `in ${projectName(projectId)}` : "in all projects";
    onConfirm({
      title: once ? `Delete one-off ${target} issues?` : `Delete all ${target} issues?`,
      description: `Every ${target} issue ${scope}${once ? " that occurred only once" : ""} is deleted with its occurrences, including those outside the selected time range. Chart totals are kept.`,
      confirmLabel: "Delete issues",
      variant: "danger",
      onConfirm: async () => {
        try {
          const query = new URLSearchParams({ status: target, projectId, once: once ? "1" : "" });
          await readJson(`${base}/groups?${query}`, { method: "DELETE" });
          setDetail(null);
          await load();
          onNotify("Issues deleted");
        } catch (err) {
          fail(err);
        }
      },
    });
  }

  async function openGroup(group: Group) {
    if (detail?.group.id === group.id) {
      setDetail(null);
      return;
    }
    try {
      setDetail(await readJson(`${base}/groups/${group.id}`));
    } catch (err) {
      fail(err);
    }
  }

  async function setGroupStatus(group: Group, next: GroupStatus) {
    const apply = (to: GroupStatus) => {
      setGroups((list) => list.map((g) => (g.id === group.id ? { ...g, status: to } : g)));
      setDetail((d) =>
        d?.group.id === group.id ? { ...d, group: { ...d.group, status: to } } : d
      );
    };
    apply(next);
    try {
      await readJson(`${base}/groups/${group.id}`, json("PATCH", { status: next }));
      onNotify(next === "open" ? "Reopened" : `Marked ${next}`);
    } catch (err) {
      apply(group.status);
      fail(err);
    }
  }

  const projectName = (id: string) => projects.find((p) => p.id === id)?.name ?? "";
  const peak = Math.max(1, ...(stats?.series.map((s) => s.errors + s.failedRequests) ?? []));
  const bucketLabel = (start: string) =>
    range === "24h"
      ? formatDateTime(start)
      : new Date(start).toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          timeZone: "UTC",
        });

  return (
    <div className="mx-auto max-w-6xl space-y-6 pt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          {(["24h", "7d", "30d"] as Range[]).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRange(r)}
              className={`${button} ${range === r ? "bg-[#141414] !border-[#3c3c3c] text-white" : ""}`}
            >
              {r}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            className={input}
            aria-label="Project"
          >
            <option value="">All projects</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <button type="button" onClick={load} disabled={loading} className={button}>
            {loading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            Refresh
          </button>
        </div>
      </div>

      {loadError && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
          {loadError}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          ["Errors", stats?.totals.errors.toLocaleString("en-US")],
          ["Failed requests", stats?.totals.failedRequests.toLocaleString("en-US")],
          ["Total requests", stats?.totals.totalRequests.toLocaleString("en-US")],
          ["Failure rate", stats && percent(stats.totals.failureRate)],
        ].map(([label, value]) => (
          <div key={label as string} className={card}>
            <p className="text-xs text-zinc-500">{label}</p>
            <p className="mt-1 text-xl font-medium text-white">{value ?? "..."}</p>
          </div>
        ))}
      </div>

      {stats && (
        <div className={card}>
          <div className="mb-3 flex gap-4 text-xs text-zinc-500">
            <span>
              <i className="mr-1.5 inline-block h-2 w-2 rounded-sm bg-red-500" />
              Errors
            </span>
            <span>
              <i className="mr-1.5 inline-block h-2 w-2 rounded-sm bg-amber-400" />
              Failed requests
            </span>
          </div>
          <div className="flex h-32 items-end gap-1">
            {stats.series.map((s) => (
              <div
                key={s.start}
                className="flex h-full flex-1 flex-col justify-end border-b border-[#262626]"
                title={`${bucketLabel(s.start)}: ${s.errors} errors, ${s.failedRequests} failed requests, failure rate ${percent(s.failureRate)}`}
              >
                <div className="bg-amber-400" style={{ height: `${(s.failedRequests / peak) * 100}%` }} />
                <div className="bg-red-500" style={{ height: `${(s.errors / peak) * 100}%` }} />
              </div>
            ))}
          </div>
          <div className="mt-1.5 flex justify-between text-[11px] text-zinc-600">
            <span>{stats.series[0] && bucketLabel(stats.series[0].start)}</span>
            <span>Now</span>
          </div>
        </div>
      )}

      <div className={card}>
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-sm font-medium">Issues</h2>
          <div className="flex gap-2">
          {status && groups.length > 0 && (
            <>
              <button type="button" className={button} onClick={() => deleteByStatus(status, true)}>
                Delete one-off
              </button>
              <button type="button" className={button} onClick={() => deleteByStatus(status)}>
                <Trash2 className="h-3.5 w-3.5" />
                Delete all {status}
              </button>
            </>
          )}
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as GroupStatus | "")}
            className={input}
            aria-label="Issue status"
          >
            <option value="open">Open</option>
            <option value="resolved">Resolved</option>
            <option value="ignored">Ignored</option>
            <option value="">All</option>
          </select>
          </div>
        </div>
        {truncated && (
          <p className="mb-2 text-xs text-amber-400">
            Showing the 100 most recently seen issues. Filter by project or status to see others.
          </p>
        )}
        {groups.length === 0 ? (
          <p className="py-6 text-center text-xs text-zinc-500">
            {loading ? "Loading..." : "No issues in this time range."}
          </p>
        ) : (
          <ul className="divide-y divide-[#1a1a1a]">
            {groups.map((g) => (
              <li key={g.id} className="py-2.5">
                <button
                  type="button"
                  onClick={() => openGroup(g)}
                  aria-expanded={detail?.group.id === g.id}
                  className="flex w-full items-start justify-between gap-4 text-left cursor-pointer"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-mono text-xs text-zinc-100">{g.message}</span>
                    <span className="block text-[11px] text-zinc-500">
                      {g.kind === "request" ? "Failed request" : g.level} · {projectName(g.projectId)} ·{" "}
                      {g.status} · last seen {formatDateTime(g.lastSeenAt)}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs text-zinc-300" title="Total occurrences">
                    {g.count.toLocaleString("en-US")}×
                  </span>
                </button>

                {detail?.group.id === g.id && (
                  <div className="mt-3 space-y-3 rounded-lg border border-[#1f1f1f] bg-black p-3 text-xs">
                    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-zinc-300">
                      {[
                        ["Message", detail.group.message],
                        ["URL", `${detail.group.method} ${detail.group.url}`.trim()],
                        ["Status code", detail.group.statusCode],
                        ["Environment", detail.group.environment],
                        ["Release", detail.group.release],
                        ["Total count", detail.group.count],
                        ["First seen", formatDateTime(detail.group.firstSeenAt)],
                        ["Last seen", formatDateTime(detail.group.lastSeenAt)],
                        ["Incident", detail.group.incidentId && "Linked (see Overview)"],
                      ]
                        .filter(([, value]) => value)
                        .map(([label, value]) => (
                          <div key={label as string} className="contents">
                            <dt className="text-zinc-500">{label}</dt>
                            <dd className="break-all">{value}</dd>
                          </div>
                        ))}
                    </dl>
                    {detail.group.stack && (
                      <pre className="max-h-64 overflow-auto rounded-lg bg-[#0a0a0a] p-3 font-mono text-[11px] text-zinc-400">
                        {detail.group.stack}
                      </pre>
                    )}
                    <div>
                      <p className="mb-1 text-zinc-500">Recent occurrences</p>
                      <ul className="max-h-48 space-y-1 overflow-auto text-[11px] text-zinc-400">
                        {detail.events.map((e) => (
                          <li key={e.id} className="break-all">
                            {formatDateTime(e.occurredAt)}
                            {e.count > 1 && ` · ${e.count}×`}
                            {e.statusCode && ` · ${e.statusCode}`}
                            {e.url && ` · ${e.url}`}
                            {e.release && ` · ${e.release}`}
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        className={primary}
                        onClick={() =>
                          onCreateIncident({
                            groupId: g.id,
                            kind: g.kind,
                            componentId:
                              projects.find((p) => p.id === g.projectId)?.componentId ?? null,
                          })
                        }
                      >
                        Create incident
                      </button>
                      {g.status === "open" ? (
                        <>
                          <button type="button" className={button} onClick={() => setGroupStatus(g, "resolved")}>
                            Resolve
                          </button>
                          <button type="button" className={button} onClick={() => setGroupStatus(g, "ignored")}>
                            Ignore
                          </button>
                        </>
                      ) : (
                        <button type="button" className={button} onClick={() => setGroupStatus(g, "open")}>
                          Reopen
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className={card}>
        <h2 className="text-sm font-medium">Projects and API keys</h2>
        <p className="mt-1 text-xs text-zinc-500">
          A key can only send events, so it is safe to include in browser code. Events older than 30
          days are deleted.
        </p>
        <form onSubmit={createProject} className="mt-3 flex flex-wrap gap-2">
          <input
            required
            minLength={2}
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Project name, e.g. Web app"
            aria-label="Project name"
            className={input}
          />
          <select
            value={componentId}
            onChange={(e) => setComponentId(e.target.value)}
            className={input}
            aria-label="Component"
          >
            <option value="">No component</option>
            {components.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <button type="submit" disabled={creating} className={primary}>
            {creating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Create project
          </button>
        </form>

        {newKey && (
          <div className="mt-3 rounded-lg border border-[#1CD86A]/30 bg-[#1CD86A]/5 p-3">
            <p className="text-xs text-zinc-200">Copy this key now. It is not shown again.</p>
            <div className="mt-2 flex items-center gap-2">
              <code className="min-w-0 break-all font-mono text-xs text-[#1CD86A]">{newKey}</code>
              <button type="button" className={button} onClick={() => copy(newKey)}>
                <Copy className="h-3.5 w-3.5" />
                Copy
              </button>
            </div>
          </div>
        )}

        <ul className="mt-3 divide-y divide-[#1a1a1a]">
          {projects.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
              <div className="text-xs">
                <p className="text-zinc-100">{p.name}</p>
                <p className="text-[11px] text-zinc-500">
                  <span className="font-mono">{p.keyPrefix}...</span> ·{" "}
                  {p.revokedAt
                    ? "revoked"
                    : p.lastUsedAt
                      ? `last used ${formatDateTime(p.lastUsedAt)}`
                      : "never used"}
                </p>
              </div>
              <div className="flex gap-2">
                {!p.revokedAt && (
                  <button type="button" className={button} onClick={() => changeProject(p, "revoke")}>
                    Revoke
                  </button>
                )}
                <button
                  type="button"
                  className={button}
                  onClick={() => changeProject(p, "delete")}
                  aria-label={`Delete ${p.name}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </li>
          ))}
        </ul>

        <div className="mt-4 space-y-3">
          {snippets(appUrl, newKey || "spm_YOUR_KEY").map((s) => (
            <div key={s.label}>
              <div className="mb-1 flex items-center justify-between">
                <span className="text-xs text-zinc-400">{s.label}</span>
                <button type="button" className={button} onClick={() => copy(s.code)}>
                  <Copy className="h-3.5 w-3.5" />
                  Copy
                </button>
              </div>
              <pre className="overflow-x-auto rounded-lg border border-[#1f1f1f] bg-black p-3 font-mono text-[11px] text-zinc-400">
                {s.code}
              </pre>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
