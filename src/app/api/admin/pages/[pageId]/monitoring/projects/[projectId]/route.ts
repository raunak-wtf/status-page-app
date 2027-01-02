import { NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { errorProjects } from "@/db/schema";
import { guardAdmin, notFound, projectView } from "@/lib/monitoring-admin";

type RouteContext = { params: Promise<{ pageId: string; projectId: string }> };

async function scope(context: RouteContext) {
  const { pageId, projectId } = await context.params;
  return and(eq(errorProjects.id, projectId), eq(errorProjects.statusPageId, pageId));
}

/** Revokes the key. Collected data is kept. */
export async function PATCH(request: Request, context: RouteContext) {
  const denied = await guardAdmin(request, true);
  if (denied) return denied;

  const [project] = await getDb()
    .update(errorProjects)
    .set({ revokedAt: sql`coalesce(${errorProjects.revokedAt}, now())` })
    .where(await scope(context))
    .returning();
  if (!project) return notFound("Project");
  return NextResponse.json({ project: projectView(project) });
}

/** Deletes the project with its groups, events and stats. */
export async function DELETE(request: Request, context: RouteContext) {
  const denied = await guardAdmin(request, true);
  if (denied) return denied;

  const [deleted] = await getDb()
    .delete(errorProjects)
    .where(await scope(context))
    .returning({ id: errorProjects.id });
  if (!deleted) return notFound("Project");
  return NextResponse.json({ ok: true });
}
