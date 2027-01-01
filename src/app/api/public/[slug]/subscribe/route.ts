import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { statusPages, subscribers } from "@/db/schema";
import { sendVerificationEmail } from "@/lib/email";
import { generateId } from "@/lib/utils";

const subscribeSchema = z.object({
  channel: z.enum(["email", "webhook"]).default("email"),
  endpoint: z.string().trim().min(4).max(300),
  allComponents: z.boolean().default(true),
  componentIds: z.array(z.string()).default([]),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const db = getDb();

  const [page] = await db
    .select()
    .from(statusPages)
    .where(eq(statusPages.slug, slug))
    .limit(1);

  if (!page || !page.isPublished) {
    return NextResponse.json({ error: "Status page not found" }, { status: 404 });
  }

  const body = await request.json();
  const parsed = subscribeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid subscription" },
      { status: 400 }
    );
  }

  const { channel, allComponents, componentIds } = parsed.data;
  const endpoint =
    channel === "email"
      ? parsed.data.endpoint.toLowerCase()
      : parsed.data.endpoint;

  if (channel === "email") {
    if (!page.allowEmailSubscriptions) {
      return NextResponse.json(
        { error: "Email subscriptions are disabled for this page" },
        { status: 403 }
      );
    }
    const emailCheck = z.string().email().safeParse(endpoint);
    if (!emailCheck.success) {
      return NextResponse.json(
        { error: "Please enter a valid email address" },
        { status: 400 }
      );
    }
  } else {
    if (!page.allowWebhookSubscriptions) {
      return NextResponse.json(
        { error: "Webhook subscriptions are disabled for this page" },
        { status: 403 }
      );
    }
    try {
      const parsedUrl = new URL(endpoint);
      if (!["http:", "https:"].includes(parsedUrl.protocol)) {
        throw new Error("Invalid protocol");
      }
    } catch {
      return NextResponse.json(
        { error: "Please enter a valid https:// webhook URL" },
        { status: 400 }
      );
    }
  }

  const verificationToken = generateId("ver");
  const unsubscribeToken = generateId("unsub");
  const resendConfigured = Boolean(process.env.RESEND_API_KEY);
  const autoVerify = channel === "webhook" || !resendConfigured;

  await db
    .insert(subscribers)
    .values({
      id: generateId("sub"),
      statusPageId: page.id,
      channel,
      endpoint,
      verified: autoVerify,
      verificationToken: autoVerify ? null : verificationToken,
      unsubscribeToken,
      allComponents,
      componentIds: allComponents ? [] : componentIds,
    })
    .onConflictDoUpdate({
      target: [subscribers.statusPageId, subscribers.channel, subscribers.endpoint],
      set: {
        allComponents,
        componentIds: allComponents ? [] : componentIds,
        ...(autoVerify ? { verified: true } : { verificationToken }),
      },
    });

  if (channel === "email" && resendConfigured) {
    await sendVerificationEmail({
      to: endpoint,
      pageName: page.name,
      pageSlug: page.slug,
      verificationToken,
    });
    return NextResponse.json({
      ok: true,
      requiresVerification: true,
      message: "Check your inbox to confirm your subscription.",
    });
  }

  return NextResponse.json({
    ok: true,
    requiresVerification: false,
    message: "You are now subscribed to updates.",
  });
}

export async function GET(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const url = new URL(request.url);
  const verifyToken = url.searchParams.get("verify");
  const unsubscribeToken = url.searchParams.get("unsubscribe");

  const db = getDb();
  const [page] = await db
    .select()
    .from(statusPages)
    .where(eq(statusPages.slug, slug))
    .limit(1);

  if (!page) {
    return new NextResponse("Status page not found", { status: 404 });
  }

  if (verifyToken) {
    await db
      .update(subscribers)
      .set({ verified: true, verificationToken: null })
      .where(
        and(
          eq(subscribers.statusPageId, page.id),
          eq(subscribers.verificationToken, verifyToken)
        )
      );
    return NextResponse.redirect(
      new URL(`/s/${page.slug}?subscribed=verified`, request.url)
    );
  }

  if (unsubscribeToken) {
    await db
      .delete(subscribers)
      .where(
        and(
          eq(subscribers.statusPageId, page.id),
          eq(subscribers.unsubscribeToken, unsubscribeToken)
        )
      );
    return NextResponse.redirect(
      new URL(`/s/${page.slug}?subscribed=removed`, request.url)
    );
  }

  return NextResponse.json({ error: "Missing token" }, { status: 400 });
}
