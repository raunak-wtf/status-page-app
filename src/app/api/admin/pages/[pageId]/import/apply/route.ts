import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { componentGroups, components, statusPages } from "@/db/schema";
import { getCurrentUser, isSameOriginRequest } from "@/lib/auth";
import { prepareImport } from "@/lib/status-import/apply";
import { ImportError, LIMITS } from "@/lib/status-import/types";
import { isStorageConfigured, uploadAssetToStorage } from "@/lib/storage";
import { generateId } from "@/lib/utils";

const applySchema = z.object({
  url: z.string().trim().min(1).max(500),
  componentIds: z.array(z.string().max(100)).max(LIMITS.components),
  logo: z.boolean(),
  favicon: z.boolean(),
  terms: z.boolean(),
  privacy: z.boolean(),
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
  const parsed = applySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid import request" }, { status: 400 });
  }
  const { url, ...selection } = parsed.data;

  try {
    const db = getDb();
    const [page] = await db.select().from(statusPages).where(eq(statusPages.id, pageId)).limit(1);
    if (!page) {
      return NextResponse.json({ error: "Status page not found" }, { status: 404 });
    }
    const [groups, comps] = await Promise.all([
      db.select().from(componentGroups).where(eq(componentGroups.statusPageId, pageId)),
      db.select().from(components).where(eq(components.statusPageId, pageId)),
    ]);

    const plan = await prepareImport(
      url,
      selection,
      { theme: page.theme, groups, components: comps },
      {
        newId: generateId,
        upload: isStorageConfigured()
          ? async (file, folder) => (await uploadAssetToStorage(file, folder)).url
          : null,
      }
    );

    const patchPage = Object.keys(plan.pagePatch).length > 0;
    // One batch is one transaction. Groups go first because components reference them.
    const queries = [
      ...(plan.groups.length
        ? [
            db
              .insert(componentGroups)
              .values(plan.groups.map((g) => ({ ...g, statusPageId: pageId })))
              .returning(),
          ]
        : []),
      ...(plan.components.length
        ? [
            db
              .insert(components)
              .values(plan.components.map((c) => ({ ...c, statusPageId: pageId })))
              .returning(),
          ]
        : []),
      ...(patchPage
        ? [
            db
              .update(statusPages)
              .set({ ...plan.pagePatch, updatedAt: new Date() })
              .where(eq(statusPages.id, pageId))
              .returning(),
          ]
        : []),
    ];
    const results: unknown[][] = queries.length
      ? await db.batch(queries as [(typeof queries)[number], ...typeof queries])
      : [];

    let next = 0;
    return NextResponse.json({
      groups: plan.groups.length ? results[next++] : [],
      components: plan.components.length ? results[next++] : [],
      pagePatch: plan.pagePatch,
      skipped: plan.skipped,
      warnings: plan.warnings,
    });
  } catch (err) {
    if (!(err instanceof ImportError)) console.error("Status page import failed", err);
    return NextResponse.json(
      { error: err instanceof ImportError ? err.message : "Import failed. Nothing was changed." },
      { status: err instanceof ImportError ? 400 : 500 }
    );
  }
}
