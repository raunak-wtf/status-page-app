import { NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import {
  components,
  incidentComponents,
  incidents,
  incidentUpdates,
  statusPages,
} from "@/db/schema";
import { getCurrentUser, isSameOriginRequest } from "@/lib/auth";
import { dispatchIncidentNotifications } from "@/lib/notifications";
import { generateId } from "@/lib/utils";

const createIncidentSchema = z.object({
  type: z.enum(["incident", "maintenance", "notice"]).default("incident"),
  title: z.string().trim().min(2, "Title is required").max(160),
  status: z.string().trim().min(2).max(40),
  impact: z
    .enum(["none", "minor", "major", "critical", "maintenance"])
    .default("minor"),
  message: z.string().trim().min(2, "Update message is required").max(4000),
  scheduledFor: z.string().nullable().optional(),
  scheduledUntil: z.string().nullable().optional(),
  notifySubscribers: z.boolean().default(true),
  components: z
    .array(
      z.object({
        componentId: z.string(),
        componentStatus: z.enum([
          "operational",
          "degraded_performance",
          "partial_outage",
          "major_outage",
          "under_maintenance",
        ]),
      })
    )
    .default([]),
});

export async function POST(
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
    const parsed = createIncidentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid incident data" },
        { status: 400 }
      );
    }

    const db = getDb();
    const [page] = await db
      .select()
      .from(statusPages)
      .where(eq(statusPages.id, pageId))
      .limit(1);

    if (!page) {
      return NextResponse.json({ error: "Status page not found" }, { status: 404 });
    }

    const data = parsed.data;
    const incidentId = generateId("inc");
    const isResolved = data.status === "resolved" || data.status === "completed";

    const [created] = await db
      .insert(incidents)
      .values({
        id: incidentId,
        statusPageId: pageId,
        type: data.type,
        title: data.title,
        status: data.status,
        impact: data.type === "maintenance" ? "maintenance" : data.impact,
        scheduledFor: data.scheduledFor ? new Date(data.scheduledFor) : null,
        scheduledUntil: data.scheduledUntil ? new Date(data.scheduledUntil) : null,
        resolvedAt: isResolved ? new Date() : null,
        notifySubscribers: data.notifySubscribers,
        createdById: user.id,
      })
      .returning();

    await db.insert(incidentUpdates).values({
      id: generateId("upd"),
      incidentId,
      status: data.status,
      message: data.message,
      notifySubscribers: data.notifySubscribers,
      createdById: user.id,
    });

    const affectedIds = data.components.map((c) => c.componentId);
    let affectedNames: string[] = [];

    if (data.components.length > 0) {
      await db.insert(incidentComponents).values(
        data.components.map((c) => ({
          id: generateId("ic"),
          incidentId,
          componentId: c.componentId,
          componentStatus: c.componentStatus,
        }))
      );

      // Update live component status if incident/maintenance is active right now
      const shouldUpdateLiveStatus =
        !isResolved && !(data.type === "maintenance" && data.status === "scheduled");

      if (shouldUpdateLiveStatus) {
        await Promise.all(
          data.components.map((c) =>
            db
              .update(components)
              .set({ status: c.componentStatus, updatedAt: new Date() })
              .where(
                and(
                  eq(components.id, c.componentId),
                  eq(components.statusPageId, pageId)
                )
              )
          )
        );
      }

      const compRows = await db
        .select({ name: components.name })
        .from(components)
        .where(inArray(components.id, affectedIds));
      affectedNames = compRows.map((r) => r.name);
    }

    if (data.notifySubscribers) {
      await dispatchIncidentNotifications({
        statusPageId: pageId,
        pageName: page.name,
        pageSlug: page.slug,
        incidentId,
        incidentTitle: data.title,
        incidentType: data.type,
        status: data.status,
        message: data.message,
        affectedComponentIds: affectedIds,
        affectedComponentNames: affectedNames,
      });
    }

    return NextResponse.json({ incident: created }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create incident" },
      { status: 500 }
    );
  }
}
