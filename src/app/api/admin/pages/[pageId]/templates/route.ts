import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { incidentTemplates } from "@/db/schema";
import { getCurrentUser, isSameOriginRequest } from "@/lib/auth";
import { generateId } from "@/lib/utils";

const createTemplateSchema = z.object({
  name: z.string().trim().min(2).max(100),
  type: z.enum(["incident", "maintenance", "notice"]).default("incident"),
  title: z.string().trim().min(2).max(160),
  status: z.string().trim().min(2).max(40),
  impact: z
    .enum(["none", "minor", "major", "critical", "maintenance"])
    .default("minor"),
  message: z.string().trim().min(2).max(4000),
  componentIds: z.array(z.string()).default([]),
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
  const parsed = createTemplateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid template" },
      { status: 400 }
    );
  }

  const db = getDb();
  const [created] = await db
    .insert(incidentTemplates)
    .values({
      id: generateId("tpl"),
      statusPageId: pageId,
      ...parsed.data,
    })
    .returning();

  return NextResponse.json({ template: created }, { status: 201 });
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
  const templateId = url.searchParams.get("id");
  if (!templateId) {
    return NextResponse.json({ error: "Missing template id" }, { status: 400 });
  }

  const db = getDb();
  await db
    .delete(incidentTemplates)
    .where(
      and(
        eq(incidentTemplates.id, templateId),
        eq(incidentTemplates.statusPageId, pageId)
      )
    );

  return NextResponse.json({ ok: true });
}
