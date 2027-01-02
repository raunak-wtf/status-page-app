import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { errorEvents, errorGroups, incidents } from "@/db/schema";
import { guardAdmin, notFound } from "@/lib/monitoring-admin";
import { GROUP_STATUSES } from "@/lib/monitoring-core";

type RouteContext = { params: Promise<{ pageId: string; groupId: string }> };

const patchSchema = z
  .object({
    status: z.enum(GROUP_STATUSES).optional(),
    incidentId: z.string().max(60).optional(),
  })
  .refine((v) => v.status || v.incidentId, "Nothing to change");

async function scope(context: RouteContext) {
  const { pageId, groupId } = await context.params;
  return and(eq(errorGroups.id, groupId), eq(errorGroups.statusPageId, pageId));
}

export async function GET(request: Request, context: RouteContext) {
  const denied = await guardAdmin(request);
  if (denied) return denied;

  const db = getDb();
  const [group] = await db
    .select()
    .from(errorGroups)
    .where(await scope(context))
    .limit(1);
  if (!group) return notFound("Error group");

  const events = await db
    .select()
    .from(errorEvents)
    .where(eq(errorEvents.groupId, group.id))
    .orderBy(desc(errorEvents.occurredAt))
    .limit(20);

  return NextResponse.json({ group, events });
}

export async function PATCH(request: Request, context: RouteContext) {
  const denied = await guardAdmin(request, true);
  if (denied) return denied;

  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid change" }, { status: 400 });
  }

  const { pageId } = await context.params;
  const db = getDb();
  if (parsed.data.incidentId) {
    const [incident] = await db
      .select({ id: incidents.id })
      .from(incidents)
      .where(
        and(
          eq(incidents.id, parsed.data.incidentId),
          eq(incidents.statusPageId, pageId)
        )
      )
      .limit(1);
    if (!incident) return notFound("Incident");
  }

  const [group] = await db
    .update(errorGroups)
    .set(parsed.data)
    .where(await scope(context))
    .returning();
  if (!group) return notFound("Error group");
  return NextResponse.json({ group });
}
