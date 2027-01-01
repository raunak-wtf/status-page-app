import { notFound, redirect } from "next/navigation";
import { asc, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import {
  componentGroups,
  components,
  incidentComponents,
  incidents,
  incidentTemplates,
  incidentUpdates,
  monitors,
  pageViews,
  problemReports,
  statusPages,
  subscribers,
} from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { getAppUrl } from "@/lib/utils";
import { PageAdminClient } from "@/components/admin/PageAdminClient";

export const dynamic = "force-dynamic";

export default async function AdminPageDetail({
  params,
}: {
  params: Promise<{ pageId: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  const { pageId } = await params;
  const db = getDb();

  const [page] = await db
    .select()
    .from(statusPages)
    .where(eq(statusPages.id, pageId))
    .limit(1);

  if (!page) {
    notFound();
  }

  const [
    groups,
    comps,
    pageIncidents,
    templates,
    subs,
    reports,
    views,
    pageMonitors,
  ] = await Promise.all([
    db
      .select()
      .from(componentGroups)
      .where(eq(componentGroups.statusPageId, pageId))
      .orderBy(asc(componentGroups.sortOrder), asc(componentGroups.createdAt)),
    db
      .select()
      .from(components)
      .where(eq(components.statusPageId, pageId))
      .orderBy(asc(components.sortOrder), asc(components.createdAt)),
    db
      .select()
      .from(incidents)
      .where(eq(incidents.statusPageId, pageId))
      .orderBy(desc(incidents.createdAt)),
    db
      .select()
      .from(incidentTemplates)
      .where(eq(incidentTemplates.statusPageId, pageId))
      .orderBy(desc(incidentTemplates.updatedAt)),
    db
      .select()
      .from(subscribers)
      .where(eq(subscribers.statusPageId, pageId))
      .orderBy(desc(subscribers.createdAt)),
    db
      .select()
      .from(problemReports)
      .where(eq(problemReports.statusPageId, pageId))
      .orderBy(desc(problemReports.createdAt)),
    db
      .select()
      .from(pageViews)
      .where(eq(pageViews.statusPageId, pageId))
      .orderBy(desc(pageViews.day))
      .limit(30),
    db
      .select()
      .from(monitors)
      .where(eq(monitors.statusPageId, pageId))
      .orderBy(desc(monitors.createdAt)),
  ]);

  const allUpdates =
    pageIncidents.length > 0
      ? await db
          .select()
          .from(incidentUpdates)
          .orderBy(desc(incidentUpdates.createdAt))
      : [];

  const allIncidentComps =
    pageIncidents.length > 0
      ? await db.select().from(incidentComponents)
      : [];

  const enrichedIncidents = pageIncidents.map((inc) => ({
    ...inc,
    updates: allUpdates.filter((u) => u.incidentId === inc.id),
    affectedComponents: allIncidentComps.filter((ic) => ic.incidentId === inc.id),
  }));

  return (
    <PageAdminClient
      initialData={{
        page,
        groups,
        components: comps,
        incidents: enrichedIncidents,
        templates,
        subscribers: subs,
        problemReports: reports,
        pageViews: views,
        monitors: pageMonitors,
      }}
      appUrl={getAppUrl()}
    />
  );
}
