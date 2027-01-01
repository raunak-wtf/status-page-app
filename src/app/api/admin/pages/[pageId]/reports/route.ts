import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { problemReports } from "@/db/schema";
import { getCurrentUser, isSameOriginRequest } from "@/lib/auth";

const updateReportSchema = z.object({
  id: z.string(),
  status: z.enum(["open", "acknowledged", "resolved"]),
});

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
  const parsed = updateReportSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid report status" }, { status: 400 });
  }

  const db = getDb();
  const [updated] = await db
    .update(problemReports)
    .set({ status: parsed.data.status })
    .where(
      and(
        eq(problemReports.id, parsed.data.id),
        eq(problemReports.statusPageId, pageId)
      )
    )
    .returning();

  return NextResponse.json({ report: updated });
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
  const id = url.searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Missing report id" }, { status: 400 });
  }

  const db = getDb();
  await db
    .delete(problemReports)
    .where(
      and(eq(problemReports.id, id), eq(problemReports.statusPageId, pageId))
    );

  return NextResponse.json({ ok: true });
}
