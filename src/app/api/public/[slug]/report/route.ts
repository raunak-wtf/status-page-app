import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { components, problemReports, statusPages, users } from "@/db/schema";
import { sendProblemReportEmail } from "@/lib/email";
import { generateId } from "@/lib/utils";

const reportSchema = z.object({
  reporterEmail: z.string().trim().email().or(z.literal("")).default(""),
  componentId: z.string().nullable().optional(),
  summary: z.string().trim().min(3, "Please enter a brief summary").max(160),
  details: z.string().trim().max(2000).default(""),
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

  if (!page || !page.isPublished || !page.showReportProblem) {
    return NextResponse.json(
      { error: "Problem reporting is not available for this page" },
      { status: 404 }
    );
  }

  const body = await request.json();
  const parsed = reportSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid report" },
      { status: 400 }
    );
  }

  const [created] = await db
    .insert(problemReports)
    .values({
      id: generateId("rep"),
      statusPageId: page.id,
      reporterEmail: parsed.data.reporterEmail,
      componentId: parsed.data.componentId || null,
      summary: parsed.data.summary,
      details: parsed.data.details,
    })
    .returning();

  // Notify supportEmail or primary admin via Resend if configured
  let recipient = page.supportEmail;
  if (!recipient) {
    const [admin] = await db.select({ email: users.email }).from(users).limit(1);
    recipient = admin?.email ?? "";
  }

  let componentName: string | undefined;
  if (parsed.data.componentId) {
    const [comp] = await db
      .select({ name: components.name })
      .from(components)
      .where(eq(components.id, parsed.data.componentId))
      .limit(1);
    componentName = comp?.name;
  }

  if (recipient) {
    await sendProblemReportEmail({
      to: recipient,
      pageName: page.name,
      reporterEmail: parsed.data.reporterEmail,
      componentName,
      summary: parsed.data.summary,
      details: parsed.data.details,
    }).catch(() => {});
  }

  return NextResponse.json({ report: created }, { status: 201 });
}
