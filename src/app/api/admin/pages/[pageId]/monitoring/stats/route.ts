import { NextResponse } from "next/server";
import { and, eq, gte, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { errorProjects, errorStats } from "@/db/schema";
import { guardAdmin, parseRange } from "@/lib/monitoring-admin";
import { buildSeries, rangeWindow } from "@/lib/monitoring-core";

export async function GET(
  request: Request,
  context: { params: Promise<{ pageId: string }> }
) {
  const denied = await guardAdmin(request);
  if (denied) return denied;

  const { pageId } = await context.params;
  const params = new URL(request.url).searchParams;
  const range = parseRange(params);
  const projectId = params.get("projectId");

  const rows = await getDb()
    .select({
      hour: errorStats.hour,
      errors: sql<number>`sum(${errorStats.errors})::float8`,
      failedRequests: sql<number>`sum(${errorStats.failedRequests})::float8`,
      totalRequests: sql<number>`sum(${errorStats.totalRequests})::float8`,
    })
    .from(errorStats)
    .innerJoin(errorProjects, eq(errorStats.projectId, errorProjects.id))
    .where(
      and(
        eq(errorProjects.statusPageId, pageId),
        gte(errorStats.hour, rangeWindow(range).since),
        projectId ? eq(errorStats.projectId, projectId) : undefined
      )
    )
    .groupBy(errorStats.hour);

  return NextResponse.json({ range, ...buildSeries(rows, range) });
}
