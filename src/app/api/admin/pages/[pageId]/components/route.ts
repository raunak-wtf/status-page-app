import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { components } from "@/db/schema";
import { getCurrentUser, isSameOriginRequest } from "@/lib/auth";
import { generateId } from "@/lib/utils";

const createComponentSchema = z.object({
  name: z.string().trim().min(1, "Component name is required").max(100),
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
});

const reorderSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      sortOrder: z.number().int().min(0),
      groupId: z.string().nullable().optional(),
    })
  ),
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
  const body = await request.json();
  const parsed = createComponentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid component data" },
      { status: 400 }
    );
  }

  const db = getDb();
  const existing = await db
    .select({ id: components.id })
    .from(components)
    .where(eq(components.statusPageId, pageId));

  const [created] = await db
    .insert(components)
    .values({
      id: generateId("cmp"),
      statusPageId: pageId,
      name: parsed.data.name,
      description: parsed.data.description ?? "",
      groupId: parsed.data.groupId ?? null,
      status: parsed.data.status ?? "operational",
      showUptime: parsed.data.showUptime ?? true,
      isVisible: parsed.data.isVisible ?? true,
      sortOrder: existing.length,
    })
    .returning();

  return NextResponse.json({ component: created }, { status: 201 });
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
  const body = await request.json();
  const parsed = reorderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid reorder payload" }, { status: 400 });
  }

  const db = getDb();
  await Promise.all(
    parsed.data.items.map((item) =>
      db
        .update(components)
        .set({
          sortOrder: item.sortOrder,
          ...(item.groupId !== undefined ? { groupId: item.groupId } : {}),
          updatedAt: new Date(),
        })
        .where(
          and(eq(components.id, item.id), eq(components.statusPageId, pageId))
        )
    )
  );

  return NextResponse.json({ ok: true });
}
