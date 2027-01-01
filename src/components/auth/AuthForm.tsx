"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck, Lock, Loader2 } from "lucide-react";

export function AuthForm({ mode }: { mode: "setup" | "login" }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [initialPageName, setInitialPageName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const endpoint = mode === "setup" ? "/api/auth/setup" : "/api/auth/login";
      const payload =
        mode === "setup"
          ? { name, email, password, initialPageName }
          : { email, password };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Authentication failed");
        return;
      }
      router.push("/admin");
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-black bg-dither-glow text-white flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-[#1f1f1f] bg-[#0a0a0a]/95 backdrop-blur-md p-8 shadow-2xl animate-fade-up">
        <div className="flex items-center gap-3.5 mb-6">
          <div className="h-10 w-10 rounded-xl bg-[#1CD86A]/10 border border-[#1CD86A]/30 flex items-center justify-center text-[#1CD86A]">
            {mode === "setup" ? (
              <ShieldCheck className="h-5 w-5" />
            ) : (
              <Lock className="h-5 w-5" />
            )}
          </div>
          <div>
            <h1 className="text-xl font-medium tracking-[-0.02em]">
              {mode === "setup"
                ? "Initialize Admin Account"
                : "Sign in to Status Admin"}
            </h1>
            <p className="text-xs text-[#B9B9B5]">
              {mode === "setup"
                ? "One-time setup. Public sign-up locks permanently after this."
                : "Sign-in only. Access is restricted to the administrator."}
            </p>
          </div>
        </div>

        {error && (
          <div className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === "setup" && (
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                Admin Name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Raunak"
                className="w-full rounded-lg border border-[#262626] bg-[#000000] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:border-[#1CD86A] focus:outline-none transition"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1.5">
              Email Address
            </label>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@company.com"
              className="w-full rounded-lg border border-[#262626] bg-[#000000] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:border-[#1CD86A] focus:outline-none transition"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1.5">
              Password
            </label>
            <input
              type="password"
              required
              minLength={mode === "setup" ? 10 : 1}
              autoComplete={mode === "setup" ? "new-password" : "current-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={
                mode === "setup" ? "At least 10 characters" : "••••••••••••"
              }
              className="w-full rounded-lg border border-[#262626] bg-[#000000] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:border-[#1CD86A] focus:outline-none transition"
            />
          </div>

          {mode === "setup" && (
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                First Status Page Name (optional)
              </label>
              <input
                type="text"
                value={initialPageName}
                onChange={(e) => setInitialPageName(e.target.value)}
                placeholder="Cognix AI Status"
                className="w-full rounded-lg border border-[#262626] bg-[#000000] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:border-[#1CD86A] focus:outline-none transition"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full mt-2 rounded-lg bg-[#1CD86A] hover:bg-[#19c460] disabled:opacity-50 text-black font-semibold text-sm py-2.5 px-4 flex items-center justify-center gap-2 transition cursor-pointer"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            {mode === "setup" ? "Create Admin & Launch" : "Sign In"}
          </button>
        </form>
      </div>
    </div>
  );
}
