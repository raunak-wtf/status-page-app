import { NextResponse } from "next/server";
import { and, desc, eq, getTableColumns, gte } from "drizzle-orm";
import { getDb } from "@/db";
import { errorGroups } from "@/db/schema";
import { guardAdmin, parseRange } from "@/lib/monitoring-admin";
import { GROUP_STATUSES, rangeWindow } from "@/lib/monitoring-core";

const PAGE_SIZE = 100;

export async function GET(
  request: Request,
  context: { params: Promise<{ pageId: string }> }
) {
  const denied = await guardAdmin(request);
  if (denied) return denied;

  const { pageId } = await context.params;
  const params = new URL(request.url).searchParams;
  const projectId = params.get("projectId");
  const status = GROUP_STATUSES.find((s) => s === params.get("status"));
  const kind = (["error", "request"] as const).find((k) => k === params.get("kind"));
  const { stack: _stack, ...columns } = getTableColumns(errorGroups);

  const groups = await getDb()
    .select(columns)
    .from(errorGroups)
    .where(
      and(
        eq(errorGroups.statusPageId, pageId),
        gte(errorGroups.lastSeenAt, rangeWindow(parseRange(params)).since),
        projectId ? eq(errorGroups.projectId, projectId) : undefined,
        status ? eq(errorGroups.status, status) : undefined,
        kind ? eq(errorGroups.kind, kind) : undefined
      )
    )
    .orderBy(desc(errorGroups.lastSeenAt))
    .limit(PAGE_SIZE + 1);

  return NextResponse.json({
    groups: groups.slice(0, PAGE_SIZE),
    truncated: groups.length > PAGE_SIZE,
  });
}

/**
 * Bulk delete by status, for all time, optionally within one project and
 * optionally limited to issues that occurred once.
 */
export async function DELETE(
  request: Request,
  context: { params: Promise<{ pageId: string }> }
) {
  const denied = await guardAdmin(request, true);
  if (denied) return denied;

  const { pageId } = await context.params;
  const params = new URL(request.url).searchParams;
  const projectId = params.get("projectId");
  const status = GROUP_STATUSES.find((s) => s === params.get("status"));
  // Without a status this would delete everything.
  if (!status) {
    return NextResponse.json({ error: "A status is required" }, { status: 400 });
  }

  await getDb()
    .delete(errorGroups)
    .where(
      and(
        eq(errorGroups.statusPageId, pageId),
        eq(errorGroups.status, status),
        projectId ? eq(errorGroups.projectId, projectId) : undefined,
        params.get("once") === "1" ? eq(errorGroups.count, 1) : undefined
      )
    );
  return NextResponse.json({ ok: true });
}
