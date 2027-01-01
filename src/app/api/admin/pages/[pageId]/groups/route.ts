import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { componentGroups } from "@/db/schema";
import { getCurrentUser, isSameOriginRequest } from "@/lib/auth";
import { generateId } from "@/lib/utils";

const createGroupSchema = z.object({
  name: z.string().trim().min(1, "Group name is required").max(80),
  description: z.string().trim().max(300).optional(),
  collapsedByDefault: z.boolean().optional(),
});

const updateGroupSchema = z.object({
  id: z.string(),
  name: z.string().trim().min(1).max(80).optional(),
  description: z.string().trim().max(300).optional(),
  collapsedByDefault: z.boolean().optional(),
  sortOrder: z.number().int().min(0).optional(),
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
  const parsed = createGroupSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid group" },
      { status: 400 }
    );
  }

  const db = getDb();
  const existing = await db
    .select({ id: componentGroups.id })
    .from(componentGroups)
    .where(eq(componentGroups.statusPageId, pageId));

  const [created] = await db
    .insert(componentGroups)
    .values({
      id: generateId("grp"),
      statusPageId: pageId,
      name: parsed.data.name,
      description: parsed.data.description ?? "",
      collapsedByDefault: parsed.data.collapsedByDefault ?? false,
      sortOrder: existing.length,
    })
    .returning();

  return NextResponse.json({ group: created }, { status: 201 });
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
  const parsed = updateGroupSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid group update" }, { status: 400 });
  }

  const db = getDb();
  const { id, ...rest } = parsed.data;
  const [updated] = await db
    .update(componentGroups)
    .set(rest)
    .where(
      and(eq(componentGroups.id, id), eq(componentGroups.statusPageId, pageId))
    )
    .returning();

  return NextResponse.json({ group: updated });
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
  const url = new URL(request.url);
  const groupId = url.searchParams.get("id");
  if (!groupId) {
    return NextResponse.json({ error: "Missing group id" }, { status: 400 });
  }

  const db = getDb();
  await db
    .delete(componentGroups)
    .where(
      and(
        eq(componentGroups.id, groupId),
        eq(componentGroups.statusPageId, pageId)
      )
    );

  return NextResponse.json({ ok: true });
}
