import { NextResponse } from "next/server";
import { asc, desc, eq } from "drizzle-orm";
import { z } from "zod";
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
import { getCurrentUser, isSameOriginRequest } from "@/lib/auth";
import { slugify } from "@/lib/utils";

const updatePageSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  slug: z.string().trim().min(2).max(64).optional(),
  customDomain: z.string().trim().max(253).nullable().optional(),
  description: z.string().max(500).optional(),
  isDefault: z.boolean().optional(),
  isPublished: z.boolean().optional(),
  timezone: z.string().max(64).optional(),
  supportUrl: z.string().max(300).optional(),
  supportEmail: z.string().max(160).optional(),
  privacyPolicyUrl: z.string().max(300).optional(),
  termsOfServiceUrl: z.string().max(300).optional(),
  logoUrl: z.string().max(500).optional(),
  faviconUrl: z.string().max(500).optional(),
  theme: z.enum(["dark", "light", "system"]).optional(),
  brandColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  hidePoweredBy: z.boolean().optional(),
  historyDisplayMode: z
    .enum(["bars_and_percentage", "bars_only", "none"])
    .optional(),
  uptimeDecimalPlaces: z.number().int().min(0).max(4).optional(),
  historyDays: z.number().int().min(30).max(90).optional(),
  operationalTitle: z.string().max(160).optional(),
  operationalSubtitle: z.string().max(300).optional(),
  customFooterText: z.string().max(300).optional(),
  showReportProblem: z.boolean().optional(),
  showSubscribeButton: z.boolean().optional(),
  allowEmailSubscriptions: z.boolean().optional(),
  allowRssSubscriptions: z.boolean().optional(),
  allowWebhookSubscriptions: z.boolean().optional(),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ pageId: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { pageId } = await context.params;
  const db = getDb();

  const [page] = await db
    .select()
    .from(statusPages)
    .where(eq(statusPages.id, pageId))
    .limit(1);

  if (!page) {
    return NextResponse.json({ error: "Status page not found" }, { status: 404 });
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

  return NextResponse.json({
    page,
    groups,
    components: comps,
    incidents: enrichedIncidents,
    templates,
    subscribers: subs,
    problemReports: reports,
    pageViews: views,
    monitors: pageMonitors,
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ pageId: string }> }
) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }

  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { pageId } = await context.params;
  try {
    const body = await request.json();
    const parsed = updatePageSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid input" },
        { status: 400 }
      );
    }

    const db = getDb();
    const updateData: Record<string, unknown> = {
      ...parsed.data,
      updatedAt: new Date(),
    };

    if (parsed.data.slug) {
      const cleaned = slugify(parsed.data.slug);
      if (!cleaned) {
        return NextResponse.json({ error: "Invalid slug" }, { status: 400 });
      }
      updateData.slug = cleaned;
    }

    if (parsed.data.customDomain !== undefined) {
      const rawDomain = (parsed.data.customDomain || "")
        .toLowerCase()
        .replace(/^https?:\/\//, "")
        .replace(/\/.*$/, "")
        .trim();
      updateData.customDomain = rawDomain || null;
    }

    if (parsed.data.isDefault) {
      await db.update(statusPages).set({ isDefault: false });
    }

    const [updated] = await db
      .update(statusPages)
      .set(updateData)
      .where(eq(statusPages.id, pageId))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: "Status page not found" }, { status: 404 });
    }

    return NextResponse.json({ page: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update page" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ pageId: string }> }
) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }

  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { pageId } = await context.params;
  const db = getDb();
  const [deleted] = await db
    .delete(statusPages)
    .where(eq(statusPages.id, pageId))
    .returning();

  if (!deleted) {
    return NextResponse.json({ error: "Status page not found" }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
