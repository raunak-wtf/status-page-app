import { NextResponse } from "next/server";
import { asc, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { components, incidents, statusPages } from "@/db/schema";
import { getCurrentUser, isSameOriginRequest } from "@/lib/auth";
import { generateId, slugify } from "@/lib/utils";

const createPageSchema = z.object({
  name: z.string().trim().min(2, "Page name is required").max(80),
  slug: z.string().trim().min(2).max(64).optional(),
  description: z.string().trim().max(500).optional(),
  theme: z.enum(["dark", "light", "system"]).optional(),
  isDefault: z.boolean().optional(),
});

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = getDb();
  const pages = await db
    .select()
    .from(statusPages)
    .orderBy(desc(statusPages.isDefault), asc(statusPages.createdAt));

  const allComponents = await db.select().from(components);
  const allIncidents = await db.select().from(incidents);

  const enriched = pages.map((page) => {
    const pageComponents = allComponents.filter((c) => c.statusPageId === page.id);
    const activeIncidents = allIncidents.filter(
      (i) =>
        i.statusPageId === page.id &&
        i.status !== "resolved" &&
        i.status !== "completed"
    );
    return {
      ...page,
      componentCount: pageComponents.length,
      activeIncidentCount: activeIncidents.length,
    };
  });

  return NextResponse.json({ pages: enriched });
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }

  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const parsed = createPageSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid input" },
        { status: 400 }
      );
    }

    const db = getDb();
    const baseSlug = slugify(parsed.data.slug || parsed.data.name) || "status";
    const existing = await db
      .select({ id: statusPages.id })
      .from(statusPages)
      .where(eq(statusPages.slug, baseSlug))
      .limit(1);

    const finalSlug =
      existing.length > 0 ? `${baseSlug}-${generateId().slice(0, 4)}` : baseSlug;

    if (parsed.data.isDefault) {
      await db.update(statusPages).set({ isDefault: false });
    }

    const pageId = generateId("sp");
    const [created] = await db
      .insert(statusPages)
      .values({
        id: pageId,
        slug: finalSlug,
        name: parsed.data.name,
        description: parsed.data.description ?? "",
        theme: parsed.data.theme ?? "dark",
        isDefault: parsed.data.isDefault ?? false,
      })
      .returning();

    return NextResponse.json({ page: created }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create page" },
      { status: 500 }
    );
  }
}
