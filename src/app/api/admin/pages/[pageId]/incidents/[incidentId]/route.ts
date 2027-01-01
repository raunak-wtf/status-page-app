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

const postUpdateSchema = z.object({
  status: z.string().trim().min(2).max(40),
  message: z.string().trim().min(2, "Message is required").max(4000),
  notifySubscribers: z.boolean().default(true),
  restoreComponentsToOperational: z.boolean().default(true),
  componentUpdates: z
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
    .optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ pageId: string; incidentId: string }> }
) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }

  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { pageId, incidentId } = await context.params;
  try {
    const body = await request.json();
    const parsed = postUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid update" },
        { status: 400 }
      );
    }

    const db = getDb();
    const [page] = await db
      .select()
      .from(statusPages)
      .where(eq(statusPages.id, pageId))
      .limit(1);

    const [incident] = await db
      .select()
      .from(incidents)
      .where(
        and(eq(incidents.id, incidentId), eq(incidents.statusPageId, pageId))
      )
      .limit(1);

    if (!page || !incident) {
      return NextResponse.json({ error: "Incident not found" }, { status: 404 });
    }

    const data = parsed.data;
    const isResolved = data.status === "resolved" || data.status === "completed";

    await db
      .update(incidents)
      .set({
        status: data.status,
        resolvedAt: isResolved ? new Date() : null,
        updatedAt: new Date(),
      })
      .where(eq(incidents.id, incidentId));

    const [createdUpdate] = await db
      .insert(incidentUpdates)
      .values({
        id: generateId("upd"),
        incidentId,
        status: data.status,
        message: data.message,
        notifySubscribers: data.notifySubscribers,
        createdById: user.id,
      })
      .returning();

    const linkedComponents = await db
      .select()
      .from(incidentComponents)
      .where(eq(incidentComponents.incidentId, incidentId));

    const affectedIds = linkedComponents.map((lc) => lc.componentId);

    if (data.componentUpdates && data.componentUpdates.length > 0) {
      await Promise.all(
        data.componentUpdates.map((cu) =>
          db
            .update(components)
            .set({ status: cu.componentStatus, updatedAt: new Date() })
            .where(
              and(
                eq(components.id, cu.componentId),
                eq(components.statusPageId, pageId)
              )
            )
        )
      );
    } else if (isResolved && data.restoreComponentsToOperational && affectedIds.length > 0) {
      await db
        .update(components)
        .set({ status: "operational", updatedAt: new Date() })
        .where(
          and(
            eq(components.statusPageId, pageId),
            inArray(components.id, affectedIds)
          )
        );
    } else if (
      incident.type === "maintenance" &&
      data.status === "in_progress" &&
      affectedIds.length > 0
    ) {
      await db
        .update(components)
        .set({ status: "under_maintenance", updatedAt: new Date() })
        .where(
          and(
            eq(components.statusPageId, pageId),
            inArray(components.id, affectedIds)
          )
        );
    }

    let affectedNames: string[] = [];
    if (affectedIds.length > 0) {
      const compRows = await db
        .select({ name: components.name })
        .from(components)
        .where(inArray(components.id, affectedIds));
      affectedNames = compRows.map((c) => c.name);
    }

    if (data.notifySubscribers) {
      await dispatchIncidentNotifications({
        statusPageId: pageId,
        pageName: page.name,
        pageSlug: page.slug,
        incidentId,
        incidentTitle: incident.title,
        incidentType: incident.type,
        status: data.status,
        message: data.message,
        affectedComponentIds: affectedIds,
        affectedComponentNames: affectedNames,
      });
    }

    return NextResponse.json({ update: createdUpdate }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to post update" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ pageId: string; incidentId: string }> }
) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }

  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { pageId, incidentId } = await context.params;
  const db = getDb();
  await db
    .delete(incidents)
    .where(and(eq(incidents.id, incidentId), eq(incidents.statusPageId, pageId)));

  return NextResponse.json({ ok: true });
}
