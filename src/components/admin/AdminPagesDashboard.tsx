"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  ExternalLink,
  LogOut,
  Plus,
  Settings,
  AlertTriangle,
  CheckCircle2,
  X,
  Loader2,
} from "lucide-react";
import type { PageListItem } from "./types";

export function AdminPagesDashboard({
  initialPages,
  user,
}: {
  initialPages: PageListItem[];
  user: { name: string; email: string };
}) {
  const router = useRouter();
  const [pages, setPages] = useState<PageListItem[]>(initialPages);
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [description, setDescription] = useState("");
  const [theme, setTheme] = useState<"dark" | "light" | "system">("dark");
  const [isDefault, setIsDefault] = useState(pages.length === 0);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setCreating(true);
    try {
      const res = await fetch("/api/admin/pages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          slug: slug.trim() || undefined,
          description,
          theme,
          isDefault,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to create status page");
        return;
      }
      setPages((prev) => [
        ...prev.map((p) => (isDefault ? { ...p, isDefault: false } : p)),
        { ...data.page, componentCount: 0, activeIncidentCount: 0 },
      ]);
      setShowCreate(false);
      setName("");
      setSlug("");
      setDescription("");
      router.push(`/admin/pages/${data.page.id}`);
    } catch {
      setError("Network error while creating status page");
    } finally {
      setCreating(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900">
      <header className="sticky top-0 z-20 border-b border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-zinc-900 text-emerald-400">
              <Activity className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-semibold tracking-tight">Status Pages</h1>
              <p className="text-xs text-zinc-500">
                Manage multiple public status pages, components, and incidents
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden text-xs text-zinc-500 sm:inline">
              {user.name} ({user.email})
            </span>
            <button
              onClick={() => setShowCreate(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-zinc-800 transition cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              New status page
            </button>
            <button
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 transition cursor-pointer"
              title="Sign out"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-8">
        {pages.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-zinc-300 bg-white p-12 text-center">
            <Activity className="mx-auto h-10 w-10 text-zinc-400 mb-3" />
            <h2 className="text-lg font-semibold">No status pages yet</h2>
            <p className="mt-1 text-sm text-zinc-500">
              Create your first status page to start tracking uptime and incidents.
            </p>
            <button
              onClick={() => setShowCreate(true)}
              className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Create status page
            </button>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {pages.map((page) => (
              <div
                key={page.id}
                className="flex flex-col justify-between rounded-xl border border-zinc-200 bg-white p-5 shadow-xs hover:border-zinc-300 transition"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {page.logoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={page.logoUrl}
                          alt={page.name}
                          className="h-8 w-8 rounded-md object-contain bg-zinc-900 p-1"
                        />
                      ) : (
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-zinc-900 text-xs font-bold text-white">
                          {page.name.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <h2 className="truncate text-sm font-semibold text-zinc-900">
                          {page.name}
                        </h2>
                        <p className="truncate text-xs text-zinc-500">
                          /s/{page.slug}
                        </p>
                      </div>
                    </div>
                    {page.isDefault && (
                      <span className="shrink-0 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                        Default
                      </span>
                    )}
                  </div>

                  {page.description && (
                    <p className="mt-3 line-clamp-2 text-xs text-zinc-600">
                      {page.description}
                    </p>
                  )}

                  <div className="mt-4 flex items-center gap-4 text-xs text-zinc-500">
                    <span>{page.componentCount} components</span>
                    {page.activeIncidentCount > 0 ? (
                      <span className="inline-flex items-center gap-1 text-amber-600 font-medium">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        {page.activeIncidentCount} active
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-emerald-600 font-medium">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        All clear
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-5 flex items-center gap-2 border-t border-zinc-100 pt-4">
                  <Link
                    href={`/admin/pages/${page.id}`}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-2 text-xs font-medium text-white hover:bg-zinc-800 transition"
                  >
                    <Settings className="h-3.5 w-3.5" />
                    Manage
                  </Link>
                  <Link
                    href={`/s/${page.slug}`}
                    target="_blank"
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 transition"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Open
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-semibold">Create Status Page</h2>
              <button
                onClick={() => setShowCreate(false)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {error && (
              <div className="mb-3 rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
                {error}
              </div>
            )}

            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Status Page Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Cognix AI Status"
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  URL Slug (optional)
                </label>
                <div className="flex items-center rounded-lg border border-zinc-300 focus-within:border-zinc-900">
                  <span className="pl-3 text-xs text-zinc-400">/s/</span>
                  <input
                    type="text"
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                    placeholder="cognix-ai"
                    className="w-full rounded-r-lg px-1.5 py-2 text-sm focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Real-time status and incident updates"
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">
                    Default Theme
                  </label>
                  <select
                    value={theme}
                    onChange={(e) =>
                      setTheme(e.target.value as "dark" | "light" | "system")
                    }
                    className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm bg-white focus:border-zinc-900 focus:outline-none"
                  >
                    <option value="dark">Dark</option>
                    <option value="light">Light</option>
                    <option value="system">System</option>
                  </select>
                </div>

                <label className="flex items-center gap-2 pt-5 text-xs text-zinc-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isDefault}
                    onChange={(e) => setIsDefault(e.target.checked)}
                    className="rounded border-zinc-300"
                  />
                  Set as root (/) page
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="rounded-lg border border-zinc-200 px-4 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
                >
                  {creating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Create page
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
