import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { components } from "@/db/schema";
import { getCurrentUser, isSameOriginRequest } from "@/lib/auth";

const updateComponentSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  description: z.string().trim().max(300).optional(),
  groupId: z.string().nullable().optional(),
  status: z
    .enum([
      "operational",
      "degraded_performance",
      "partial_outage",
      "major_outage",
      "under_maintenance",
    ])
    .optional(),
  showUptime: z.boolean().optional(),
  isVisible: z.boolean().optional(),
  sortOrder: z.number().int().min(0).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ pageId: string; componentId: string }> }
) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }

  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { pageId, componentId } = await context.params;
  const body = await request.json();
  const parsed = updateComponentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input" },
      { status: 400 }
    );
  }

  const db = getDb();
  const [updated] = await db
    .update(components)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(
      and(
        eq(components.id, componentId),
        eq(components.statusPageId, pageId)
      )
    )
    .returning();

  if (!updated) {
    return NextResponse.json({ error: "Component not found" }, { status: 404 });
  }

  return NextResponse.json({ component: updated });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ pageId: string; componentId: string }> }
) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }

  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { pageId, componentId } = await context.params;
  const db = getDb();
  const [deleted] = await db
    .delete(components)
    .where(
      and(
        eq(components.id, componentId),
        eq(components.statusPageId, pageId)
      )
    )
    .returning();

  if (!deleted) {
    return NextResponse.json({ error: "Component not found" }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
