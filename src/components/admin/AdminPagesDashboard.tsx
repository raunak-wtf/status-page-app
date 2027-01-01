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
    <div className="min-h-screen bg-black bg-dither-glow text-white">
      <header className="sticky top-0 z-20 border-b border-[#1f1f1f] bg-black/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#1CD86A]/30 bg-[#1CD86A]/10 text-[#1CD86A]">
              <Activity className="h-4 w-4" />
            </div>
            <div>
              <h1 className="text-base font-medium tracking-[-0.02em] text-white">
                Status Pages
              </h1>
              <p className="text-xs text-[#B9B9B5]">
                Manage public status pages, components, monitors, and incidents
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="hidden text-xs text-zinc-500 sm:inline">
              {user.name} · {user.email}
            </span>
            <button
              onClick={() => setShowCreate(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1CD86A] px-3.5 py-2 text-xs font-semibold text-black hover:bg-[#19c460] transition cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              New status page
            </button>
            <button
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#262626] bg-[#0a0a0a] px-3 py-2 text-xs font-medium text-zinc-300 hover:border-[#3c3c3c] hover:text-white transition cursor-pointer"
              title="Sign out"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-10">
        {pages.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#262626] bg-[#0a0a0a]/90 p-14 text-center animate-fade-up">
            <Activity className="mx-auto h-10 w-10 text-[#1CD86A] mb-3" />
            <h2 className="text-lg font-medium">No status pages yet</h2>
            <p className="mt-1 text-sm text-[#B9B9B5]">
              Create your first status page to start tracking uptime and incidents.
            </p>
            <button
              onClick={() => setShowCreate(true)}
              className="mt-6 inline-flex items-center gap-1.5 rounded-lg bg-[#1CD86A] px-4 py-2 text-xs font-semibold text-black hover:bg-[#19c460] transition cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Create status page
            </button>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3 animate-fade-up">
            {pages.map((page) => (
              <div
                key={page.id}
                className="group flex flex-col justify-between rounded-xl border border-[#1f1f1f] bg-[#0a0a0a]/95 p-5 transition hover:border-[#3c3c3c]"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      {page.logoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={page.logoUrl}
                          alt={page.name}
                          className="h-9 w-9 rounded-lg object-contain border border-[#262626] bg-black p-1"
                        />
                      ) : (
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#262626] bg-[#141414] text-xs font-semibold text-white">
                          {page.name.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <h2 className="truncate text-sm font-medium text-white">
                          {page.name}
                        </h2>
                        <p className="truncate text-xs font-mono text-zinc-500">
                          /s/{page.slug}
                        </p>
                      </div>
                    </div>
                    {page.isDefault && (
                      <span className="shrink-0 rounded-full border border-[#1CD86A]/30 bg-[#1CD86A]/10 px-2 py-0.5 text-[10px] font-medium text-[#1CD86A]">
                        Default
                      </span>
                    )}
                  </div>

                  {page.description && (
                    <p className="mt-3 line-clamp-2 text-xs text-[#B9B9B5]">
                      {page.description}
                    </p>
                  )}

                  <div className="mt-4 flex items-center gap-4 text-xs text-zinc-500">
                    <span>{page.componentCount} components</span>
                    {page.activeIncidentCount > 0 ? (
                      <span className="inline-flex items-center gap-1.5 text-amber-400 font-medium">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        {page.activeIncidentCount} active
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-[#1CD86A] font-medium">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Operational
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-5 flex items-center gap-2 border-t border-[#1f1f1f] pt-4">
                  <Link
                    href={`/admin/pages/${page.id}`}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-white px-3 py-2 text-xs font-semibold text-black hover:bg-zinc-200 transition"
                  >
                    <Settings className="h-3.5 w-3.5" />
                    Manage
                  </Link>
                  <Link
                    href={`/s/${page.slug}`}
                    target="_blank"
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#262626] bg-[#121212] px-3 py-2 text-xs font-medium text-zinc-300 hover:border-[#3c3c3c] hover:text-white transition"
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-[#262626] bg-[#0a0a0a] p-6 shadow-2xl animate-fade-up">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-medium text-white">
                Create Status Page
              </h2>
              <button
                onClick={() => setShowCreate(false)}
                className="rounded-lg p-1 text-zinc-500 hover:bg-[#141414] hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {error && (
              <div className="mb-3 rounded-lg bg-red-500/10 border border-red-500/30 px-3 py-2 text-xs text-red-300">
                {error}
              </div>
            )}

            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">
                  Status Page Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Cognix AI Status"
                  className="w-full rounded-lg border border-[#262626] bg-black px-3 py-2 text-sm text-white focus:border-[#1CD86A] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">
                  URL Slug (optional)
                </label>
                <div className="flex items-center rounded-lg border border-[#262626] bg-black focus-within:border-[#1CD86A]">
                  <span className="pl-3 text-xs font-mono text-zinc-500">/s/</span>
                  <input
                    type="text"
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                    placeholder="cognix-ai"
                    className="w-full rounded-r-lg bg-transparent px-1.5 py-2 text-sm text-white focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Real-time status and incident updates"
                  className="w-full rounded-lg border border-[#262626] bg-black px-3 py-2 text-sm text-white focus:border-[#1CD86A] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1">
                    Default Theme
                  </label>
                  <select
                    value={theme}
                    onChange={(e) =>
                      setTheme(e.target.value as "dark" | "light" | "system")
                    }
                    className="w-full rounded-lg border border-[#262626] bg-black px-3 py-2 text-sm text-white focus:border-[#1CD86A] focus:outline-none"
                  >
                    <option value="dark">Dark</option>
                    <option value="light">Light</option>
                    <option value="system">System</option>
                  </select>
                </div>

                <label className="flex items-center gap-2 pt-5 text-xs text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isDefault}
                    onChange={(e) => setIsDefault(e.target.checked)}
                    className="rounded border-zinc-700 accent-[#1CD86A]"
                  />
                  Set as root (/) page
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="rounded-lg border border-[#262626] px-4 py-2 text-xs font-medium text-zinc-300 hover:bg-[#141414] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#1CD86A] px-4 py-2 text-xs font-semibold text-black hover:bg-[#19c460] disabled:opacity-50 cursor-pointer"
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
