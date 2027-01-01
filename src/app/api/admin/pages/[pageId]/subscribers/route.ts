import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { subscribers } from "@/db/schema";
import { getCurrentUser, isSameOriginRequest } from "@/lib/auth";
import { generateId } from "@/lib/utils";

const createSubscriberSchema = z.object({
  channel: z.enum(["email", "webhook"]).default("email"),
  endpoint: z.string().trim().min(3).max(300),
  allComponents: z.boolean().default(true),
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
  const parsed = createSubscriberSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid subscriber" },
      { status: 400 }
    );
  }

  const db = getDb();
  const endpoint =
    parsed.data.channel === "email"
      ? parsed.data.endpoint.toLowerCase()
      : parsed.data.endpoint;

  const [created] = await db
    .insert(subscribers)
    .values({
      id: generateId("sub"),
      statusPageId: pageId,
      channel: parsed.data.channel,
      endpoint,
      verified: true,
      unsubscribeToken: generateId("unsub"),
      allComponents: parsed.data.allComponents,
      componentIds: parsed.data.componentIds,
    })
    .onConflictDoUpdate({
      target: [subscribers.statusPageId, subscribers.channel, subscribers.endpoint],
      set: {
        verified: true,
        allComponents: parsed.data.allComponents,
        componentIds: parsed.data.componentIds,
      },
    })
    .returning();

  return NextResponse.json({ subscriber: created }, { status: 201 });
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
  const subId = url.searchParams.get("id");
  if (!subId) {
    return NextResponse.json({ error: "Missing subscriber id" }, { status: 400 });
  }

  const db = getDb();
  await db
    .delete(subscribers)
    .where(
      and(eq(subscribers.id, subId), eq(subscribers.statusPageId, pageId))
    );

  return NextResponse.json({ ok: true });
}
