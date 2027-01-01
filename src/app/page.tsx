import Link from "next/link";
import { redirect } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { statusPages } from "@/db/schema";
import { hasAnyAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function RootPage() {
  try {
    const initialized = await hasAnyAdmin();
    if (!initialized) {
      redirect("/setup");
    }

    const db = getDb();
    const [defaultPage] = await db
      .select({ slug: statusPages.slug })
      .from(statusPages)
      .where(eq(statusPages.isPublished, true))
      .orderBy(desc(statusPages.isDefault))
      .limit(1);

    if (defaultPage) {
      redirect(`/s/${defaultPage.slug}`);
    }
  } catch (err) {
    // Allow Next.js redirects to propagate
    if (
      err &&
      typeof err === "object" &&
      "digest" in err &&
      typeof (err as { digest?: string }).digest === "string" &&
      (err as { digest: string }).digest.startsWith("NEXT_REDIRECT")
    ) {
      throw err;
    }

    return (
      <div className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center p-6">
        <div className="max-w-lg rounded-2xl border border-zinc-800 bg-zinc-900 p-8 space-y-4">
          <h1 className="text-xl font-semibold">Status Page Setup Required</h1>
          <p className="text-sm text-zinc-400">
            Configure your <code className="text-emerald-400">DATABASE_URL</code>{" "}
            in <code className="text-zinc-200">.env</code>, run{" "}
            <code className="text-emerald-400">npm run db:push</code>, and then
            visit <code className="text-emerald-400">/setup</code> to create your
            single admin account.
          </p>
          <div className="flex gap-3 pt-2">
            <Link
              href="/setup"
              className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
            >
              Go to Setup
            </Link>
            <Link
              href="/admin"
              className="rounded-lg border border-zinc-700 px-4 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
            >
              Admin Portal
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center p-6">
      <div className="text-center space-y-4">
        <h1 className="text-2xl font-semibold">No public status pages yet</h1>
        <p className="text-sm text-zinc-400">
          Sign in to the admin portal to create and publish your first status
          page.
        </p>
        <Link
          href="/admin"
          className="inline-block rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
        >
          Open Admin Portal
        </Link>
      </div>
    </div>
  );
}
