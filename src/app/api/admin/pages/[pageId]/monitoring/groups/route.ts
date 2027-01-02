import { NextResponse } from "next/server";
import { and, desc, eq, getTableColumns, gte } from "drizzle-orm";
import { getDb } from "@/db";
import { errorGroups } from "@/db/schema";
import { guardAdmin, parseRange } from "@/lib/monitoring-admin";
import { GROUP_STATUSES, rangeWindow } from "@/lib/monitoring-core";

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
    .limit(100);

  return NextResponse.json({ groups });
}
