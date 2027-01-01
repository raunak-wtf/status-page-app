import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { monitors } from "@/db/schema";
import { getCurrentUser, isSameOriginRequest } from "@/lib/auth";
import { runSingleMonitor } from "@/lib/monitors";
import { generateId } from "@/lib/utils";

const createMonitorSchema = z.object({
  name: z.string().trim().min(2).max(100),
  url: z.string().trim().url("Enter a valid https:// URL"),
  method: z.enum(["GET", "HEAD"]).default("GET"),
  expectedStatus: z.number().int().min(100).max(599).default(200),
  timeoutMs: z.number().int().min(1000).max(30000).default(10000),
  componentId: z.string().nullable().optional(),
  autoUpdateComponent: z.boolean().default(true),
  autoCreateIncident: z.boolean().default(false),
});

const patchMonitorSchema = z.object({
  id: z.string(),
  action: z.enum(["run", "toggle"]).optional(),
  isActive: z.boolean().optional(),
  autoUpdateComponent: z.boolean().optional(),
  autoCreateIncident: z.boolean().optional(),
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
  const parsed = createMonitorSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid monitor config" },
      { status: 400 }
    );
  }

  const db = getDb();
  const [created] = await db
    .insert(monitors)
    .values({
      id: generateId("mon"),
      statusPageId: pageId,
      name: parsed.data.name,
      url: parsed.data.url,
      method: parsed.data.method,
      expectedStatus: parsed.data.expectedStatus,
      timeoutMs: parsed.data.timeoutMs,
      componentId: parsed.data.componentId || null,
      autoUpdateComponent: parsed.data.autoUpdateComponent,
      autoCreateIncident: parsed.data.autoCreateIncident,
    })
    .returning();

  // Immediately run an initial check
  const result = await runSingleMonitor(created);

  return NextResponse.json({ monitor: created, result }, { status: 201 });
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
  const parsed = patchMonitorSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid monitor update" }, { status: 400 });
  }

  const db = getDb();
  const [monitor] = await db
    .select()
    .from(monitors)
    .where(
      and(eq(monitors.id, parsed.data.id), eq(monitors.statusPageId, pageId))
    )
    .limit(1);

  if (!monitor) {
    return NextResponse.json({ error: "Monitor not found" }, { status: 404 });
  }

  if (parsed.data.action === "run") {
    const result = await runSingleMonitor(monitor);
    return NextResponse.json({ result });
  }

  const [updated] = await db
    .update(monitors)
    .set({
      ...(parsed.data.isActive !== undefined
        ? { isActive: parsed.data.isActive }
        : {}),
      ...(parsed.data.autoUpdateComponent !== undefined
        ? { autoUpdateComponent: parsed.data.autoUpdateComponent }
        : {}),
      ...(parsed.data.autoCreateIncident !== undefined
        ? { autoCreateIncident: parsed.data.autoCreateIncident }
        : {}),
      updatedAt: new Date(),
    })
    .where(eq(monitors.id, monitor.id))
    .returning();

  return NextResponse.json({ monitor: updated });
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
    return NextResponse.json({ error: "Missing monitor id" }, { status: 400 });
  }

  const db = getDb();
  await db
    .delete(monitors)
    .where(and(eq(monitors.id, id), eq(monitors.statusPageId, pageId)));

  return NextResponse.json({ ok: true });
}
