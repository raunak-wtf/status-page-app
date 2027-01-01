import { redirect } from "next/navigation";
import { asc, desc } from "drizzle-orm";
import { getDb } from "@/db";
import { components, incidents, statusPages } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { AdminPagesDashboard } from "@/components/admin/AdminPagesDashboard";

export const dynamic = "force-dynamic";

export default async function AdminHomePage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  const db = getDb();
  const [pages, allComponents, allIncidents] = await Promise.all([
    db
      .select()
      .from(statusPages)
      .orderBy(desc(statusPages.isDefault), asc(statusPages.createdAt)),
    db.select().from(components),
    db.select().from(incidents),
  ]);

  const enriched = pages.map((page) => ({
    ...page,
    componentCount: allComponents.filter((c) => c.statusPageId === page.id).length,
    activeIncidentCount: allIncidents.filter(
      (i) =>
        i.statusPageId === page.id &&
        i.status !== "resolved" &&
        i.status !== "completed"
    ).length,
  }));

  return (
    <AdminPagesDashboard
      initialPages={enriched}
      user={{ name: user.name, email: user.email }}
    />
  );
}
