import { NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { components, errorProjects, statusPages } from "@/db/schema";
import { guardAdmin, notFound, projectView } from "@/lib/monitoring-admin";
import { generateApiKey, sha256Hex } from "@/lib/monitoring-core";
import { generateId } from "@/lib/utils";

type RouteContext = { params: Promise<{ pageId: string }> };

const createSchema = z.object({
  name: z.string().trim().min(2, "Name is required").max(80),
  componentId: z.string().max(60).nullable().optional(),
});

export async function GET(request: Request, context: RouteContext) {
  const denied = await guardAdmin(request);
  if (denied) return denied;

  const { pageId } = await context.params;
  const rows = await getDb()
    .select()
    .from(errorProjects)
    .where(eq(errorProjects.statusPageId, pageId))
    .orderBy(asc(errorProjects.createdAt));

  return NextResponse.json({ projects: rows.map(projectView) });
}

/** The full key is returned here once and only its hash is stored. */
export async function POST(request: Request, context: RouteContext) {
  const denied = await guardAdmin(request, true);
  if (denied) return denied;

  const { pageId } = await context.params;
  const parsed = createSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid project" },
      { status: 400 }
    );
  }

  const db = getDb();
  const [page] = await db
    .select({ id: statusPages.id })
    .from(statusPages)
    .where(eq(statusPages.id, pageId))
    .limit(1);
  if (!page) return notFound("Status page");

  const componentId = parsed.data.componentId || null;
  if (componentId) {
    const [component] = await db
      .select({ id: components.id })
      .from(components)
      .where(and(eq(components.id, componentId), eq(components.statusPageId, pageId)))
      .limit(1);
    if (!component) return notFound("Component");
  }

  const key = generateApiKey();
  const [project] = await db
    .insert(errorProjects)
    .values({
      id: generateId("epj"),
      statusPageId: pageId,
      name: parsed.data.name,
      componentId,
      keyHash: await sha256Hex(key),
      keyPrefix: key.slice(0, 12),
    })
    .returning();

  return NextResponse.json({ project: projectView(project), key }, { status: 201 });
}
