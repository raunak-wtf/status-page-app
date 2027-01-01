import { redirect } from "next/navigation";
import { getCurrentUser, hasAnyAdmin } from "@/lib/auth";
import { AuthForm } from "@/components/auth/AuthForm";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const user = await getCurrentUser();
  if (user) {
    redirect("/admin");
  }

  let initialized = true;
  try {
    initialized = await hasAnyAdmin();
  } catch {
    return (
      <div className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center p-6">
        <div className="max-w-lg rounded-2xl border border-amber-500/30 bg-zinc-900 p-6 space-y-3">
          <h1 className="text-lg font-semibold text-amber-400">
            Database Not Configured
          </h1>
          <p className="text-sm text-zinc-300">
            Add your Neon PostgreSQL <code className="text-emerald-400">DATABASE_URL</code> to{" "}
            <code className="text-zinc-200">.env</code> and run{" "}
            <code className="text-emerald-400">npm run db:push</code> to initialize the tables.
          </p>
        </div>
      </div>
    );
  }

  if (!initialized) {
    redirect("/setup");
  }

  return <AuthForm mode="login" />;
}
