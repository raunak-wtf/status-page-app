import { NextResponse } from "next/server";
import { asc, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { components, incidents, statusPages } from "@/db/schema";
import {
  computeOverallStatus,
  isIncidentActive,
  type ComponentStatus,
} from "@/lib/status-types";
import { getAppUrl } from "@/lib/utils";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Cache-Control": "public, max-age=30",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const db = getDb();

  const [page] = await db
    .select()
    .from(statusPages)
    .where(eq(statusPages.slug, slug))
    .limit(1);

  if (!page || !page.isPublished) {
    return NextResponse.json(
      { error: "Status page not found" },
      { status: 404, headers: CORS_HEADERS }
    );
  }

  const [comps, pageIncidents] = await Promise.all([
    db
      .select()
      .from(components)
      .where(eq(components.statusPageId, page.id))
      .orderBy(asc(components.sortOrder)),
    db
      .select()
      .from(incidents)
      .where(eq(incidents.statusPageId, page.id))
      .orderBy(desc(incidents.createdAt))
      .limit(20),
  ]);

  const visibleComps = comps.filter((c) => c.isVisible);
  const activeIncidents = pageIncidents.filter((i) => isIncidentActive(i.status));
  const hasActiveMaint = activeIncidents.some(
    (i) => i.type === "maintenance" && i.status === "in_progress"
  );

  const overall = computeOverallStatus(
    visibleComps.map((c) => c.status as ComponentStatus),
    hasActiveMaint
  );

  return NextResponse.json(
    {
      page: {
        name: page.name,
        slug: page.slug,
        url: `${getAppUrl()}/s/${page.slug}`,
        updatedAt: page.updatedAt,
      },
      status: {
        indicator: overall.status,
        title:
          overall.status === "operational" ? page.operationalTitle : overall.title,
        description:
          overall.status === "operational"
            ? page.operationalSubtitle
            : overall.subtitle,
      },
      components: visibleComps.map((c) => ({
        id: c.id,
        name: c.name,
        status: c.status,
      })),
      activeIncidents: activeIncidents.map((i) => ({
        id: i.id,
        title: i.title,
        type: i.type,
        status: i.status,
        impact: i.impact,
        createdAt: i.createdAt,
        url: `${getAppUrl()}/s/${page.slug}/incidents/${i.id}`,
      })),
    },
    { headers: CORS_HEADERS }
  );
}
